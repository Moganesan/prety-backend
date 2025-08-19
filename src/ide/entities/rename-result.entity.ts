import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class RenameResult {
  @Field()
  success: boolean;

  @Field()
  oldPath: string;

  @Field()
  newPath: string;

  @Field()
  itemType: string; // 'file' or 'directory'

  @Field()
  message: string;
}
