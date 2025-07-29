import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';
import { AuthGuard } from '@/auth/guards/auth.guard';
import { CurrentUser } from '@/auth/decorators/current-user.decorator';

@Resolver()
export class UsersResolver {
  constructor(private readonly usersService: UsersService) {}

  @Query(() => [User], { name: 'users' })
  @UseGuards(AuthGuard)
  findAll() {
    return this.usersService.findAll();
  }

  @Query(() => User, { name: 'user' })
  @UseGuards(AuthGuard)
  findOne(@Args('id', { type: () => String }) id: string) {
    return this.usersService.getUserById(id);
  }

  @Query(() => User, { name: 'me' })
  @UseGuards(AuthGuard)
  getCurrentUser(@CurrentUser() user: any) {
    return this.usersService.getUserById(user.id);
  }

  @Mutation(() => User)
  createUser(@Args('createUserInput') createUserInput: CreateUserInput) {
    return this.usersService.createUser(
      createUserInput.username,
      createUserInput.email,
      createUserInput.password,
      createUserInput.profile,
    );
  }

  @Mutation(() => User)
  @UseGuards(AuthGuard)
  updateUser(
    @Args('updateUserInput') updateUserInput: UpdateUserInput,
    @CurrentUser() user: any,
  ) {
    return this.usersService.updateUser(user.id, updateUserInput);
  }

  @Mutation(() => User)
  @UseGuards(AuthGuard)
  removeUser(@Args('id', { type: () => String }) id: string) {
    return this.usersService.deleteUser(id);
  }
}
