import { Resolver, Query, Args } from '@nestjs/graphql';
import { TemplatesService } from './templates.service';
import { Template } from './entities/template.entity';

@Resolver(() => Template)
export class TemplatesResolver {
  constructor(private readonly templatesService: TemplatesService) {}

  @Query(() => [Template])
  async getAllTemplates() {
    return this.templatesService.getAllTemplates();
  }

  @Query(() => Template, { nullable: true })
  async getTemplateByName(@Args('name') name: string) {
    return this.templatesService.getTemplateByName(name);
  }

  @Query(() => Template, { nullable: true })
  async getTemplateById(@Args('id') id: string) {
    return this.templatesService.getTemplateById(id);
  }

  @Query(() => [Template])
  async getTemplatesByCategory(@Args('category') category: string) {
    return this.templatesService.getTemplatesByCategory(category);
  }

  @Query(() => [Template])
  async searchTemplates(@Args('query') query: string) {
    return this.templatesService.searchTemplates(query);
  }
}
