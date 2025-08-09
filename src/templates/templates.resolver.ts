import { Resolver, Query, Mutation, Args, Int } from '@nestjs/graphql';
import { TemplatesService, CreateTemplateDto, UpdateTemplateDto } from './templates.service';
import { UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Resolver('Template')
@UseGuards(AuthGuard)
export class TemplatesResolver {
  constructor(private readonly templatesService: TemplatesService) {}

  @Query()
  async getAllTemplates() {
    return this.templatesService.getAllTemplates();
  }

  @Query()
  async getTemplateByName(@Args('name') name: string) {
    return this.templatesService.getTemplateByName(name);
  }

  @Query()
  async getTemplateById(@Args('id') id: string) {
    return this.templatesService.getTemplateById(id);
  }

  @Query()
  async getTemplatesByCategory(@Args('category') category: string) {
    return this.templatesService.getTemplatesByCategory(category);
  }

  @Query()
  async searchTemplates(@Args('query') query: string) {
    return this.templatesService.searchTemplates(query);
  }

  @Mutation()
  async createTemplate(
    @Args('data') data: CreateTemplateDto,
    @CurrentUser() user: any,
  ) {
    // You can add admin check here if needed
    return this.templatesService.createTemplate(data);
  }

  @Mutation()
  async updateTemplate(
    @Args('id') id: string,
    @Args('data') data: UpdateTemplateDto,
    @CurrentUser() user: any,
  ) {
    // You can add admin check here if needed
    return this.templatesService.updateTemplate(id, data);
  }

  @Mutation()
  async deleteTemplate(
    @Args('id') id: string,
    @CurrentUser() user: any,
  ) {
    // You can add admin check here if needed
    return this.templatesService.deleteTemplate(id);
  }
}
