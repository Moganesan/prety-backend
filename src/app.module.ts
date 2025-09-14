import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AppResolver } from './app.resolver';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import * as Joi from 'joi';
import configuration from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { ECSModule } from './ecs/ecs.module';
import { TemplatesModule } from './templates/templates.module';
import { ProjectsModule } from './projects/projects.module';
import { IDEModule } from './ide/ide.module';
import { ChatModule } from './chat/chat.module';
import { PaymentsModule } from './payments/payments.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { GeoLocationModule } from './geo-location/geo-location.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: ((process.env.NODE_ENV || '').trim().toLowerCase() === 'production'),
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
      validationSchema: Joi.object({
        // Server Configuration
        NODE_ENV: Joi.string()
          .valid('development', 'production', 'test')
          .default('development'),
        PORT: Joi.number().default(3001),
        DOMAIN: Joi.string().required(),

        // Database
        DATABASE_URL: Joi.string().required(),

        // Frontend
        FRONTEND_URL: Joi.string().required(),

        // Google OAuth
        GOOGLE_CLIENT_ID: Joi.string().required(),
        GOOGLE_CLIENT_SECRET: Joi.string().required(),
        GOOGLE_CALLBACK_URL: Joi.string().required(),

        // GitHub OAuth
        GITHUB_CLIENT_ID: Joi.string().required(),
        GITHUB_CLIENT_SECRET: Joi.string().required(),
        GITHUB_CALLBACK_URL: Joi.string().required(),

        // Security
        COOKIE_SECRET: Joi.string().required(),

        // Email Configuration
        MAIL_HOST: Joi.string().required(),
        MAIL_PORT: Joi.number().default(587),
        MAIL_USER: Joi.string().required(),
        MAIL_PASS: Joi.string().required(),

        // AI APIs
        OPENAI_API_KEY: Joi.string().optional(),
        ANTHROPIC_API_KEY: Joi.string().optional(),

        // GitHub Configuration
        GITHUB_TOKEN: Joi.string().required(),
        GITHUB_ORG: Joi.string().default('pretty-developer'),
        GITHUB_API_URL: Joi.string().default('https://api.github.com'),

        // AWS Configuration
        AWS_REGION: Joi.string().default('us-east-1'),
        AWS_ACCESS_KEY_ID: Joi.string().required(),
        AWS_SECRET_ACCESS_KEY: Joi.string().required(),
        AWS_S3_BUCKET: Joi.string().required(),

        // ECS Configuration
        AWS_ECS_CLUSTER_NAME: Joi.string().required(),
        AWS_ECS_TASK_DEFINITION_ARN: Joi.string().required(),

        // Network Configuration
        AWS_SUBNET_ID: Joi.string().required(),
        AWS_SECURITY_GROUP_ID: Joi.string().required(),

        // Route 53 Configuration
        AWS_HOSTED_ZONE_ID: Joi.string().required(),
        AWS_DOMAIN_NAME: Joi.string().default('prettyai.dev'),

        // Backend URL
        BACKEND_URL: Joi.string().required(),

        // CLI Tool S3 Configuration
        CLI_TOOL_S3_BUCKET: Joi.string().required(),
        CLI_TOOL_S3_KEY: Joi.string().required(),

        // Template S3 Configuration
        TEMPLATE_S3_BUCKET: Joi.string().required(),
        TEMPLATE_S3_KEY: Joi.string().required(),

        // EFS Configuration
        AWS_EFS_FILE_SYSTEM_ID: Joi.string().required(),
        AWS_EFS_ACCESS_POINT_ID: Joi.string().optional(),
        EFS_MOUNT_PATH: Joi.string().default('/app/efs-mount'),
        EFS_PROJECT_PATH: Joi.string().default('/app/project'),
        // Payments
        RAZORPAY_KEY_ID: Joi.string().required(),
        RAZORPAY_KEY_SECRET: Joi.string().required(),
        RAZORPAY_WEBHOOK_SECRET: Joi.string().required(),
        RAZORPAY_CALLBACK_URL: Joi.string().required(),
      }),
    }),
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        transport: {
          host: configService.get('mail.host'),
          port: configService.get('mail.port'),
          secure: false,
          auth: {
            user: configService.get('mail.user'),
            pass: configService.get('mail.pass'),
          },
        },
        template: {
          dir: process.cwd() + '/email-templates',
          adapter: new HandlebarsAdapter(),
          options: { strict: true },
        },
      }),
      inject: [ConfigService],
    }),
    PrismaModule,
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: 'schema.gql',
      playground: (process.env.NODE_ENV || '').trim().toLowerCase() !== 'production',
      introspection: (process.env.NODE_ENV || '').trim().toLowerCase() !== 'production',
      context: ({ req, res }) => ({ req, res }),
      formatError: (error) => {
        // Log GraphQL errors
        console.error('GraphQL Error:', {
          message: error.message,
          locations: error.locations,
          path: error.path,
          extensions: error.extensions,
        });
        return error;
      },
      // Enable Apollo's built-in logging
      logger: console,
      // Log all requests
      plugins: [
        {
          requestDidStart: async (requestContext) => {
            const { request, operationName } = requestContext;
            console.log(`📥 GraphQL Request: ${operationName || 'Anonymous'} - ${request.query?.substring(0, 100)}...`);
            return {
              willSendResponse: async (requestContext) => {
                const { response } = requestContext;
                const responseBody = response.body as any;
                if (responseBody.errors) {
                  console.error(`❌ GraphQL Errors in ${operationName}:`, responseBody.errors);
                } else {
                  console.log(`✅ GraphQL Response: ${operationName || 'Anonymous'}`);
                }
              },
            };
          },
        },
      ],
    }),
    AuthModule,
    ECSModule,
    TemplatesModule,
    ProjectsModule,
    IDEModule,
    ChatModule,
    PaymentsModule,
    SubscriptionsModule,
    GeoLocationModule,
  ],
  controllers: [AppController],
  providers: [AppService, AppResolver],
})
export class AppModule { }
