import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateTemplateDto {
  name: string;
  displayName: string;
  description?: string;
  s3Bucket: string;
  s3Key: string;
  category?: string;
  tags?: string[];
}

export interface UpdateTemplateDto {
  displayName?: string;
  description?: string;
  s3Bucket?: string;
  s3Key?: string;
  category?: string;
  tags?: string[];
  isActive?: boolean;
}

@Injectable()
export class TemplatesService {
  constructor(private prisma: PrismaService) {}

  async createTemplate(data: CreateTemplateDto) {
    return this.prisma.template.create({
      data: {
        ...data,
        tags: data.tags || [],
      },
    });
  }

  async getAllTemplates() {
    return this.prisma.template.findMany({
      where: { isActive: true },
      orderBy: { displayName: 'asc' },
    });
  }

  async getTemplateByName(name: string) {
    return this.prisma.template.findUnique({
      where: { name },
    });
  }

  async getTemplateById(id: string) {
    return this.prisma.template.findUnique({
      where: { id },
    });
  }

  async updateTemplate(id: string, data: UpdateTemplateDto) {
    return this.prisma.template.update({
      where: { id },
      data: {
        ...data,
        tags: data.tags || undefined,
      },
    });
  }

  async deleteTemplate(id: string) {
    return this.prisma.template.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async getTemplatesByCategory(category: string) {
    return this.prisma.template.findMany({
      where: { 
        category,
        isActive: true 
      },
      orderBy: { displayName: 'asc' },
    });
  }

  async searchTemplates(query: string) {
    return this.prisma.template.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { displayName: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
          { tags: { hasSome: [query] } },
        ],
        isActive: true,
      },
      orderBy: { displayName: 'asc' },
    });
  }
}
