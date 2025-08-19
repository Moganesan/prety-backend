import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { IDEService } from './ide.service';
import { IDEContainerStatus } from './entities/container-status.entity';
import { FileInfo } from './entities/file-info.entity';
import { CommandResult } from './entities/command-result.entity';
import { ProjectUrls } from './entities/project-urls.entity';
import { DevServerStatus } from './entities/dev-server-status.entity';
import { ProjectInfo } from './entities/project-info.entity';
import { RenameResult } from './entities/rename-result.entity';
import { WriteFileInput } from './dto/write-file.input';
import { CreateFileInput } from './dto/create-file.input';
import { RunCommandInput } from './dto/run-command.input';
import { DeleteFileInput } from './dto/delete-file.input';
import { RenameFileInput } from './dto/rename-file.input';
import { AuthGuard } from '@/auth/guards/auth.guard';
import { CurrentUser } from '@/auth/decorators/current-user.decorator';

@Resolver()
export class IDEResolver {
  constructor(private readonly ideService: IDEService) {}

  @Query(() => IDEContainerStatus)
  @UseGuards(AuthGuard)
  async getContainerStatus(@Args('projectId') projectId: string): Promise<IDEContainerStatus> {
    return this.ideService.getContainerStatus(projectId);
  }

  @Query(() => [FileInfo])
  @UseGuards(AuthGuard)
  async listFiles(
    @Args('projectId') projectId: string,
    @Args('directory', { defaultValue: '' }) directory: string,
    @Args('tree', { defaultValue: false }) tree: boolean
  ): Promise<FileInfo[]> {
    const result = await this.ideService.listFiles(projectId, directory, tree);
    return result.files || [];
  }

  @Query(() => String)
  @UseGuards(AuthGuard)
  async readFile(
    @Args('projectId') projectId: string,
    @Args('filePath') filePath: string
  ): Promise<string> {
    return this.ideService.readFile(projectId, filePath);
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async writeFile(@Args('input') input: WriteFileInput): Promise<boolean> {
    await this.ideService.writeFile(input.projectId, input.filePath, input.content);
    return true;
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async createFile(@Args('input') input: CreateFileInput): Promise<boolean> {
    await this.ideService.createFile(input.projectId, input.filePath, input.isDirectory);
    return true;
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async deleteFile(@Args('input') input: DeleteFileInput): Promise<boolean> {
    await this.ideService.deleteFile(input.projectId, input.filePath);
    return true;
  }

  @Mutation(() => RenameResult)
  @UseGuards(AuthGuard)
  async renameFile(@Args('input') input: RenameFileInput): Promise<RenameResult> {
    return this.ideService.renameFile(input.projectId, input.oldPath, input.newPath);
  }

  @Mutation(() => CommandResult)
  @UseGuards(AuthGuard)
  async runCommand(@Args('input') input: RunCommandInput): Promise<CommandResult> {
    const result = await this.ideService.runCommand(input.projectId, input.command, input.cwd);
    return {
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      success: true
    };
  }

  @Mutation(() => CommandResult)
  @UseGuards(AuthGuard)
  async buildProject(@Args('projectId') projectId: string): Promise<CommandResult> {
    const result = await this.ideService.buildProject(projectId);
    return {
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      success: true
    };
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async startDevServer(@Args('projectId') projectId: string): Promise<boolean> {
    await this.ideService.startDevServer(projectId);
    return true;
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async stopDevServer(@Args('projectId') projectId: string): Promise<boolean> {
    await this.ideService.stopDevServer(projectId);
    return true;
  }

  @Query(() => ProjectUrls)
  @UseGuards(AuthGuard)
  async getProjectUrls(@Args('projectId') projectId: string): Promise<ProjectUrls> {
    return this.ideService.getProjectUrls(projectId);
  }

  @Query(() => DevServerStatus)
  @UseGuards(AuthGuard)
  async getDevServerStatus(@Args('projectId') projectId: string): Promise<DevServerStatus> {
    const result = await this.ideService.getDevServerStatus(projectId);
    return {
      isRunning: result.isRunning || false,
      port: result.port,
      url: result.url,
      pid: result.pid
    };
  }

  @Query(() => ProjectInfo)
  @UseGuards(AuthGuard)
  async getProjectInfo(@Args('projectId') projectId: string): Promise<ProjectInfo> {
    const result = await this.ideService.getProjectInfo(projectId);
    return result as ProjectInfo;
  }
}
