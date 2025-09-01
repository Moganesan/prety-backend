import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { ECSService } from '../ecs/ecs.service';

const execAsync = promisify(exec);

@Injectable()
export class EFSBackupService {
  private readonly logger = new Logger(EFSBackupService.name);
  private readonly s3Client: S3Client;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ecsService: ECSService,
  ) {
    this.s3Client = new S3Client({
      region: this.configService.get('AWS_REGION', 'ap-south-1'),
    });
  }

  /**
   * Create a backup of a project from EFS to S3
   */
  async backupProject(projectId: string): Promise<string> {
    try {
      this.logger.log(`Starting backup for project ${projectId}`);

      // Get project info
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, name: true },
      });

      if (!project) {
        throw new Error(`Project ${projectId} not found`);
      }

      // Create backup filename
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFileName = `backup-${projectId}-${timestamp}.tar.gz`;
      const backupKey = `backups/${projectId}/${backupFileName}`;

      // Create temporary backup file
      const tempBackupPath = `/tmp/${backupFileName}`;
      const projectPath = `/app/project/template`;

      // Check if project directory exists
      if (!fs.existsSync(projectPath)) {
        throw new Error(`Project directory not found: ${projectPath}`);
      }

      // Create tar archive
      this.logger.log(`Creating tar archive for ${projectPath}`);
      await execAsync(`tar -czf ${tempBackupPath} -C ${projectPath} .`);

      // Upload to S3
      this.logger.log(`Uploading backup to S3: ${backupKey}`);
      const fileStream = fs.createReadStream(tempBackupPath);

      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.configService.get('S3_BACKUP_BUCKET'),
          Key: backupKey,
          Body: fileStream,
          Metadata: {
            projectId,
            projectName: project.name,
            backupType: 'efs',
            timestamp,
          },
        })
      );

      // Clean up temporary file
      fs.unlinkSync(tempBackupPath);

      // Update database with backup info
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          lastBackupAt: new Date(),
          backupStatus: 'COMPLETED',
          backupS3Key: backupKey,
        },
      });

      this.logger.log(`Backup completed for project ${projectId}: ${backupKey}`);
      return backupKey;
    } catch (error) {
      this.logger.error(`Backup failed for project ${projectId}:`, error);

      // Update database with backup failure
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          lastBackupAt: new Date(),
          backupStatus: 'FAILED',
        },
      });

      throw error;
    }
  }

  /**
   * Restore a project from S3 backup to EFS
   */
  async restoreProject(projectId: string, backupS3Key: string): Promise<void> {
    try {
      this.logger.log(`Starting restore for project ${projectId} from ${backupS3Key}`);

      // Download backup from S3
      const tempBackupPath = `/tmp/restore-${projectId}.tar.gz`;

      await execAsync(
        `aws s3 cp s3://${this.configService.get('S3_BACKUP_BUCKET')}/${backupS3Key} ${tempBackupPath}`
      );

      // Create project directory
      const projectPath = `/app/project/template`;
      await execAsync(`mkdir -p ${projectPath}`);

      // Extract backup
      this.logger.log(`Extracting backup to ${projectPath}`);
      await execAsync(`tar -xzf ${tempBackupPath} -C ${projectPath}`);

      // Clean up temporary file
      fs.unlinkSync(tempBackupPath);

      // Update database
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          lastRestoreAt: new Date(),
          restoreStatus: 'COMPLETED',
        },
      });

      this.logger.log(`Restore completed for project ${projectId}`);
    } catch (error) {
      this.logger.error(`Restore failed for project ${projectId}:`, error);

      // Update database with restore failure
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          lastRestoreAt: new Date(),
          restoreStatus: 'FAILED',
        },
      });

      throw error;
    }
  }

  /**
   * List available backups for a project
   */
  async listBackups(projectId: string): Promise<any[]> {
    try {
      const { execSync } = require('child_process');

      const result = execSync(
        `aws s3 ls s3://${this.configService.get('S3_BACKUP_BUCKET')}/backups/${projectId}/ --recursive --output json`,
        { encoding: 'utf8' }
      );

      const backups = JSON.parse(result);
      return backups.Contents || [];
    } catch (error) {
      this.logger.error(`Failed to list backups for project ${projectId}:`, error);
      return [];
    }
  }

  /**
   * Schedule automatic backups for all projects
   */
  async scheduleBackups(): Promise<void> {
    try {
      this.logger.log('Starting scheduled backup for all projects');

      // Get all projects and filter by real-time AWS status
      const projects = await this.prisma.project.findMany({
        where: {
          taskArn: { not: null }, // Only projects with active containers
        },
        select: { id: true, taskArn: true },
      });

      // Filter to only running projects using AWS ECS status
      const runningProjects = [];
      for (const project of projects) {
        try {
          const status = await this.ecsService.getProjectStatus(project.id);
          if (status === 'RUNNING') {
            runningProjects.push(project);
          }
        } catch (error) {
          console.warn(`Could not get status for project ${project.id}:`, error);
        }
      }

      for (const project of runningProjects) {
        try {
          await this.backupProject(project.id);
          this.logger.log(`Scheduled backup completed for project ${project.id}`);
        } catch (error) {
          this.logger.error(`Scheduled backup failed for project ${project.id}:`, error);
        }
      }
    } catch (error) {
      this.logger.error('Scheduled backup process failed:', error);
    }
  }
}
