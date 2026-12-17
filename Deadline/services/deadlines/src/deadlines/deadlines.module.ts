import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { StudentTokenGuard } from '../auth/student-token.guard';
import { Deadline, DeadlineSchema } from './deadline.schema';
import { DeadlinesController } from './deadlines.controller';
import { DeadlinesService } from './deadlines.service';
import { ReminderScheduler } from './reminder.scheduler';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Deadline.name, schema: DeadlineSchema }]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const demo = config.get('NODE_ENV') === 'development' && config.get('DEADLINE_DEMO_MODE') === 'true';
        const secret = config.get<string>('DEADLINE_JWT_SECRET')
          ?? (demo ? 'campus-os-deadlines-local-demo-only-key' : undefined);
        if (!secret || secret.length < 32) {
          throw new Error('Set DEADLINE_JWT_SECRET to a secret of at least 32 characters.');
        }

        return {
          secret,
          verifyOptions: { algorithms: ['HS256'], issuer: 'campus-os', audience: 'campus-os-deadlines' },
        };
      },
    }),
  ],
  controllers: [DeadlinesController],
  providers: [StudentTokenGuard, DeadlinesService, ReminderScheduler],
})
export class DeadlinesModule {}
