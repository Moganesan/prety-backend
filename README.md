# Prety Backend

A clean NestJS backend project with GraphQL and Prisma setup.

## Tech Stack

- **Framework**: NestJS
- **GraphQL**: Apollo Server with code-first approach
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: JWT (ready to implement)
- **Language**: TypeScript

## Project Structure

```
src/
├── app.controller.ts      # Basic REST controller
├── app.service.ts         # Basic service
├── app.module.ts          # Main application module
├── app.resolver.ts        # Basic GraphQL resolver
├── main.ts               # Application entry point
└── prisma/
    ├── prisma.module.ts   # Prisma module
    └── prisma.service.ts  # Prisma service
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- PostgreSQL database
- pnpm package manager

### Installation

1. Clone the repository
2. Install dependencies:

   ```bash
   pnpm install
   ```

3. Set up environment variables:

   ```bash
   cp .env.example .env
   ```

   Update the `.env` file with your database credentials.

4. Generate Prisma client:

   ```bash
   pnpm run prisma:generate
   ```

5. Run database migrations:
   ```bash
   pnpm run prisma:migrate
   ```

### Development

Start the development server:

```bash
pnpm run start:dev
```

The application will be available at:

- REST API: http://localhost:3001
- GraphQL Playground: http://localhost:3001/graphql

### Available Scripts

- `pnpm run build` - Build the application
- `pnpm run start` - Start the application
- `pnpm run start:dev` - Start in development mode with hot reload
- `pnpm run start:debug` - Start in debug mode
- `pnpm run start:prod` - Start in production mode
- `pnpm run lint` - Run ESLint
- `pnpm run test` - Run tests
- `pnpm run test:e2e` - Run end-to-end tests

### Prisma Commands

- `pnpm run prisma:generate` - Generate Prisma client
- `pnpm run prisma:migrate` - Run database migrations
- `pnpm run prisma:studio` - Open Prisma Studio
- `pnpm run db:push` - Push schema changes to database

## Environment Variables

Create a `.env` file in the root directory:

```env
# Database Configuration
DATABASE_URL="postgresql://username:password@localhost:5432/database_name"

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=7d

# App Configuration
PORT=3001
NODE_ENV=development
```

## GraphQL Schema

The GraphQL schema is automatically generated from your TypeScript decorators. You can view it at the GraphQL Playground.

## Database Schema

The database schema is defined in `prisma/schema.prisma`. Update it and run migrations to apply changes.

## Next Steps

This is a clean project setup. You can now:

1. Define your database models in `prisma/schema.prisma`
2. Create GraphQL entities using `@ObjectType()` decorators
3. Create DTOs using `@InputType()` decorators
4. Implement resolvers using `@Resolver()`, `@Query()`, and `@Mutation()` decorators
5. Add authentication and authorization
6. Implement your business logic

## License

This project is private and unlicensed.
