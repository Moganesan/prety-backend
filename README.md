# Prety Backend

A comprehensive NestJS backend for Pretty AI platform, featuring GraphQL and REST APIs, ECS container management, IDE functionality, and AI-powered project generation.

## Features

- **🔐 Authentication**: JWT with RS256, Google OAuth, Local Strategy
- **📊 GraphQL API**: Apollo Server with code-first approach
- **🗄️ Database**: PostgreSQL with Prisma ORM
- **☁️ ECS Integration**: AWS ECS container management
- **💻 IDE API**: REST API for project file operations
- **🤖 AI Generation**: CLI tool integration for project creation
- **📧 Email**: Nodemailer for email verification
- **🔧 Templates**: S3-based project templates
- **🌐 DNS Management**: Route 53 integration

## Tech Stack

- **Framework**: NestJS
- **GraphQL**: Apollo Server with code-first approach
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: JWT with RS256 algorithm, Google OAuth, Local Strategy
- **Email**: Nodemailer for email verification
- **Language**: TypeScript
- **Configuration**: @nestjs/config with Joi validation
- **Cloud**: AWS ECS, S3, Route 53
- **Container**: Docker with Nginx reverse proxy
- **IDE**: Express.js REST API server

## Environment Configuration

This project uses `@nestjs/config` for environment variable management with the following features:

### Environment Files

- `.env` - Default environment variables (committed to git)
- `.env.local` - Local overrides (not committed)
- `.env.production` - Production-specific variables
- `.env.example` - Template for other developers

### Required Environment Variables

````bash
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

# AWS Configuration
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key

# ECS Configuration
AWS_ECS_CLUSTER_NAME=your-ecs-cluster
AWS_ECS_TASK_DEFINITION_ARN=your-task-definition-arn
AWS_SUBNET_ID=your-subnet-id
AWS_SECURITY_GROUP_ID=your-security-group-id

# Route 53 Configuration
AWS_HOSTED_ZONE_ID=your-hosted-zone-id
AWS_DOMAIN_NAME=prettyai.dev

# S3 Configuration
AWS_S3_BUCKET=your-s3-bucket
CLI_TOOL_S3_BUCKET=your-cli-tool-bucket
CLI_TOOL_S3_KEY=pretty-cli-v1.0.0.zip

# Backend Configuration
BACKEND_URL=http://localhost:3001

# Anthropic Configuration
ANTHROPIC_API_KEY=your-anthropic-api-key

# GitHub Configuration
GITHUB_TOKEN=your-github-token
ORG=pretty-developer

### Setup Instructions

1. Copy `env.example` to `.env`:
   ```bash
   cp env.example .env
````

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
│   ├── entities/           # GraphQL entities
│   ├── guards/             # Authentication guards
│   ├── strategies/         # Passport strategies
│   ├── decorators/         # Custom decorators
│   ├── auth.controller.ts  # REST authentication endpoints
│   ├── auth.resolver.ts    # GraphQL authentication resolvers
│   ├── auth.service.ts     # Authentication business logic
│   └── auth.module.ts      # Authentication module
├── users/                  # Users module
│   ├── dto/               # User DTOs
│   ├── entities/          # User GraphQL entities
│   ├── users.resolver.ts  # User GraphQL resolvers
│   ├── users.service.ts   # User business logic
│   └── users.module.ts    # Users module
├── projects/               # Projects module
│   ├── dto/               # Project DTOs
│   ├── entities/          # Project GraphQL entities
│   ├── projects.resolver.ts # Project GraphQL resolvers
│   ├── projects.service.ts # Project business logic
│   └── projects.module.ts # Projects module
├── ecs/                    # ECS container management
│   ├── entities/          # ECS entities
│   ├── ecs.controller.ts  # ECS REST endpoints
│   ├── ecs.resolver.ts    # ECS GraphQL resolvers
│   ├── ecs.service.ts     # ECS business logic
│   └── ecs.module.ts      # ECS module
├── ide/                    # IDE functionality
│   ├── ide.controller.ts  # IDE REST endpoints
│   ├── ide.service.ts     # IDE business logic
│   └── ide.module.ts      # IDE module
├── templates/              # Templates module
│   ├── dto/               # Template DTOs
│   ├── entities/          # Template GraphQL entities
│   ├── templates.resolver.ts # Template GraphQL resolvers
│   ├── templates.service.ts # Template business logic
│   └── templates.module.ts # Templates module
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
  fullname        String?
  bio             String?
  profile         String?
  password        String?
  isEmailVerified Boolean  @default(false)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  // Relations
  projects      Project[]
  aiGenerations AIGeneration[]

  @@map("users")
}
```

### Project Model

```prisma
model Project {
  id               String         @id @default(cuid())
  name             String?        # Optional - can be set later
  description      String?
  userId           String
  user             User     @relation(fields: [userId], references: [id])
  files            File[]
  builds           Build[]
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  isPublic         Boolean  @default(false)
  template         String?        # Template name (e.g., "vite-react-ts")
  buildStatus      String?        # 'pending', 'building', 'success', 'failed'
  buildUrl         String?        # CDN URL for built project
  prompt           String         # Original user prompt
  aiModel          String         # 'gpt-4', 'gpt-3.5-turbo'
  tokensUsed       Int?           # Tokens consumed
  cost             Float?         # Cost in USD
  AIGeneration     AIGeneration[]

  // ECS Container fields
  taskArn          String?        # ECS task ARN
  serviceName      String?        # ECS service name
  clusterName      String?        # ECS cluster name
  deploymentStatus ProjectStatus? # 'INITIALIZING', 'PENDING', 'RUNNING', 'STOPPED', 'FAILED', 'MODIFYING'
  publicUrl        String?        # Public URL of deployed website

  // Relations
  modifications ProjectModification[]
  templateInfo  Template? @relation(fields: [template], references: [name])
}
```

### Template Model

```prisma
model Template {
  id          String   @id @default(cuid())
  name        String   @unique        # e.g., "vite-react-ts", "nextjs", "vue"
  displayName String                  # e.g., "Vite + React + TypeScript"
  description String?
  s3Bucket    String                  # S3 bucket name
  s3Key       String                  # S3 key (e.g., "vite-react-ts.zip")
  category    String?                 # e.g., "React", "Vue", "Next.js"
  tags        String[]                # e.g., ["react", "typescript", "vite"]
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  // Relations
  projects Project[]

  @@map("templates")
}
```

### File Model

```prisma
model File {
  id        String   @id @default(cuid())
  name      String
  path      String?  # File path in project
  content   String?  # NULL for S3-only files
  s3Key     String?  # S3 key for asset files
  type      String   # tsx, ts, css, png, jpg, etc.
  size      Int      # File size in bytes
  projectId String
  project   Project  @relation(fields: [projectId], references: [id])
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  version   Int      @default(1)
  isAsset   Boolean  @default(false) # true for images, fonts, etc.

  @@index([projectId])
  @@index([type])
  @@index([isAsset])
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

## API Features

### Authentication

#### REST Endpoints

- `GET /auth/google` - Initiate Google OAuth
- `GET /auth/google/callback` - Google OAuth callback

#### GraphQL Mutations

- `login(login: LoginInput!)` - User login
- `signUp(email: String!)` - User registration with email verification
- `completeSignUp(completeSignUp: CreateAuthInput!)` - Complete user registration
- `verifyEmail(token: String!)` - Verify email token
- `verifySession(session: String!)` - Verify session token

#### GraphQL Queries

- `users` - Get all users (protected)
- `user(id: String!)` - Get user by ID (protected)
- `me` - Get current user (protected)

### Projects

#### GraphQL Mutations

- `createProject(data: CreateProjectInput!)` - Create new project
- `modifyProject(projectId: String!, data: ModifyProjectInput!)` - Modify existing project
- `updateProject(projectId: String!, data: UpdateProjectInput!)` - Update project metadata
- `deleteProject(projectId: String!)` - Delete project
- `restartProject(projectId: String!)` - Restart project container

#### GraphQL Queries

- `getProject(projectId: String!)` - Get project details
- `getMyProjects` - Get user's projects
- `getProjectStatus(projectId: String!)` - Get container status
- `getProjectModificationHistory(projectId: String!)` - Get modification history

### IDE API (REST)

The IDE API provides file operations and project management through REST endpoints:

#### File Operations

- `GET /api/ide/files?directory=path` - List files in directory
- `GET /api/ide/files/read?filePath=path` - Read file content
- `POST /api/ide/files/write` - Write file content
- `POST /api/ide/files/create` - Create file/directory
- `DELETE /api/ide/files/delete?filePath=path` - Delete file

#### Command Execution

- `POST /api/ide/command/run` - Execute command in container

#### Project Operations

- `POST /api/ide/project/build` - Build project
- `POST /api/ide/project/dev-server/start` - Start development server
- `POST /api/ide/project/dev-server/stop` - Stop development server
- `GET /api/ide/project/info` - Get project information
- `GET /dev-server/status` - Check development server status

### Templates

#### GraphQL Queries

- `getAllTemplates` - Get all available templates
- `getTemplateByName(name: String!)` - Get template by name
- `getTemplateById(id: String!)` - Get template by ID
- `getTemplatesByCategory(category: String!)` - Get templates by category
- `searchTemplates(query: String!)` - Search templates

### ECS Container Management

#### REST Endpoints

- `POST /api/ecs/container-ready` - Webhook for container readiness
- `GET /api/ecs/containers` - List active containers
- `POST /api/ecs/containers/:id/stop` - Stop container
- `POST /api/ecs/containers/:id/restart` - Restart container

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

## Container Architecture

### Project Container Setup

Each project runs in its own ECS container with the following architecture:

#### Port Configuration

- **Port 80**: Production build (Nginx serves static files) + API reverse proxy
- **Port 3000**: Development server (Vite with hot reload)
- **Port 8080**: IDE API server (Express.js) - internal only

#### Nginx Configuration

```nginx
# Production server - serve static files from build
server {
    listen 80;
    location / {
        root /app/project/template/dist;  # Static files
    }
    location /api/ {
        proxy_pass http://localhost:8080;  # IDE API proxy
    }
}
```

#### Directory Structure

```
/app/project/
├── template/          # Project source code
│   ├── src/
│   ├── package.json
│   └── dist/         # Production build
└── templates/        # Template storage
```

### Development Workflow

1. **Project Creation**: User provides prompt → AI generates project → Container deployed
2. **Development**: IDE API allows file operations and command execution
3. **Hot Reload**: Development server runs on port 3000 with instant updates
4. **Production**: Nginx serves optimized build from `/dist` folder
5. **API Access**: All IDE operations go through nginx proxy on `/api/*`

## Next Steps

This is a complete platform setup. You can now:

1. Configure your AWS credentials and ECS cluster
2. Set up S3 buckets for templates and CLI tools
3. Configure Route 53 for domain management
4. Set up Google OAuth and email services
5. Deploy templates to S3
6. Configure the CLI tool for AI generation
7. Set up monitoring and logging
8. Implement cost optimization features

## License

This project is private and unlicensed.
