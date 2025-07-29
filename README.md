# Prety Backend

A clean NestJS backend project with GraphQL and Prisma setup, featuring comprehensive authentication with both REST and GraphQL endpoints.

## Tech Stack

- **Framework**: NestJS
- **GraphQL**: Apollo Server with code-first approach
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: JWT with RS256 algorithm, Google OAuth, Local Strategy
- **Email**: Nodemailer for email verification
- **Language**: TypeScript
- **Configuration**: @nestjs/config with Joi validation

## Environment Configuration

This project uses `@nestjs/config` for environment variable management with the following features:

### Environment Files
- `.env` - Default environment variables (committed to git)
- `.env.local` - Local overrides (not committed)
- `.env.production` - Production-specific variables
- `.env.example` - Template for other developers

### Required Environment Variables

```bash
# Database Configuration
DATABASE_URL="postgresql://username:password@localhost:5432/prety_backend"

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=7d

# App Configuration
PORT=3001
NODE_ENV=development

# Google OAuth Configuration
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback

# Frontend URL
FRONTEND_URL=http://localhost:3000/

# Domain for cookies
DOMAIN=localhost

# Cookie Secret
COOKIE_SECRET=your-cookie-secret

# Email Configuration
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your-email@gmail.com
MAIL_PASS=your-app-password
```

### Setup Instructions

1. Copy `env.example` to `.env`:
   ```bash
   cp env.example .env
   ```

2. Update the `.env` file with your actual values

3. For local development, create `.env.local` for any overrides

4. For production, create `.env.production` with production values

### Configuration Features

- **Type Safety**: All environment variables are typed through ConfigService
- **Validation**: Joi schema validates all required environment variables at startup
- **Centralized**: All configuration is managed through `src/config/configuration.ts`
- **Environment-specific**: Different files for different environments
- **Security**: Sensitive data is not committed to git

## Project Structure

```
src/
├── auth/                    # Authentication module
│   ├── dto/                # Data Transfer Objects
│   │   ├── create-auth.input.ts
│   │   ├── login.input.ts
│   │   └── update-auth.input.ts
│   ├── entities/           # GraphQL entities
│   │   ├── auth.entity.ts
│   │   └── verifyEmail.entity.ts
│   ├── guards/             # Authentication guards
│   │   ├── auth.guard.ts
│   │   └── google-auth.guard.ts
│   ├── strategies/         # Passport strategies
│   │   ├── google.strategy.ts
│   │   └── local.strategy.ts
│   ├── decorators/         # Custom decorators
│   │   └── current-user.decorator.ts
│   ├── auth.controller.ts  # REST authentication endpoints
│   ├── auth.resolver.ts    # GraphQL authentication resolvers
│   ├── auth.service.ts     # Authentication business logic
│   └── auth.module.ts      # Authentication module
├── users/                  # Users module
│   ├── dto/               # User DTOs
│   │   ├── create-user.input.ts
│   │   └── update-user.input.ts
│   ├── entities/          # User GraphQL entities
│   │   └── user.entity.ts
│   ├── users.resolver.ts  # User GraphQL resolvers
│   ├── users.service.ts   # User business logic
│   └── users.module.ts    # Users module
├── app.controller.ts       # Basic REST controller
├── app.service.ts          # Basic service
├── app.module.ts           # Main application module
├── app.resolver.ts         # Basic GraphQL resolver
├── main.ts                 # Application entry point
└── prisma/
    ├── prisma.module.ts    # Prisma module
    └── prisma.service.ts   # Prisma service
```

## Database Schema

### User Model
```prisma
model User {
  id              String   @id @default(cuid())
  email           String   @unique
  username        String   @unique
  bio             String?
  profile         String?
  password        String
  isEmailVerified Boolean  @default(false)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  // Relations
  projects Project[]

  @@map("users")
}
```

### Project Model
```prisma
model Project {
  id          String   @id @default(uuid())
  name        String
  description String?
  ownerId     String
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  // Relations
  owner  User   @relation(fields: [userId], references: [id])
  files  File[]
  userId String

  @@map("projects")
}
```

### File Model
```prisma
model File {
  id        String   @id @default(uuid())
  name      String
  path      String
  content   String
  projectId String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  // Relations
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)

  @@map("files")
}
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
   cp env.example .env
   ```

   Update the `.env` file with your database credentials and other configuration.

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

## Authentication Features

### REST Endpoints

- `GET /auth/google` - Initiate Google OAuth
- `GET /auth/google/callback` - Google OAuth callback

### GraphQL Mutations

- `login(login: LoginInput!)` - User login
- `signUp(email: String!)` - User registration with email verification
- `completeSignUp(completeSignUp: CreateAuthInput!)` - Complete user registration
- `verifyEmail(token: String!)` - Verify email token
- `verifySession(session: String!)` - Verify session token

### GraphQL Queries

- `users` - Get all users (protected)
- `user(id: String!)` - Get user by ID (protected)
- `me` - Get current user (protected)

### Authentication Guards

- `AuthGuard` - Protects routes and resolvers using JWT
- `GoogleOauthGuard` - Handles Google OAuth authentication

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

# Google OAuth Configuration
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback

# Frontend URL
FRONTEND_URL=http://localhost:3000/

# Domain for cookies
DOMAIN=localhost

# Cookie Secret
COOKIE_SECRET=your-cookie-secret

# Email Configuration (for MailerModule)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your-email@gmail.com
MAIL_PASS=your-app-password
```

## GraphQL Schema

The GraphQL schema is automatically generated from your TypeScript decorators. You can view it at the GraphQL Playground.

## Authentication Flow

1. **User Registration**: Users can register via email or Google OAuth
2. **Email Verification**: Email verification is required for new registrations
3. **Login**: Users can login with email/password or Google OAuth
4. **JWT Tokens**: RS256 algorithm is used for JWT signing
5. **Protected Routes**: Use `@UseGuards(AuthGuard)` to protect endpoints
6. **Current User**: Use `@CurrentUser()` decorator to get current user

## User Model Features

- **Unique Email & Username**: Each user has unique email and username
- **Email Verification**: `isEmailVerified` field tracks verification status
- **Profile & Bio**: Optional profile picture and bio fields
- **Password Security**: Passwords are hashed using bcrypt
- **Timestamps**: Automatic `createdAt` and `updatedAt` tracking

## Next Steps

This is a complete authentication setup. You can now:

1. Configure your Google OAuth credentials
2. Set up your email service for verification emails
3. Customize the authentication flow as needed
4. Add more user management features
5. Implement additional OAuth providers
6. Add role-based access control

## License

This project is private and unlicensed.
