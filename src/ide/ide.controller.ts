import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { IDEService } from './ide.service';
import { AuthGuard } from '@/auth/guards/auth.guard';

@Controller('api/ide')
@UseGuards(AuthGuard)
export class IDEController {
  constructor(private readonly ideService: IDEService) {}

  @Get('files')
  async listFiles(
    @Query('projectId') projectId: string,
    @Query('directory') directory: string = '',
    @Query('tree') tree: string = 'false'
  ) {
    try {
      const isTree = tree === 'true';
      const result = await this.ideService.listFiles(projectId, directory, isTree);
      return { success: true, files: result.files || [] };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
