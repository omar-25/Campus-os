import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { CampusTokenGuard } from '../auth/campus-token.guard.js';
import { AdminComplaintsController } from './admin-complaints.controller.js';
import { Complaint, ComplaintSchema } from './complaint.schema.js';
import { ComplaintsController } from './complaints.controller.js';
import { ComplaintsService } from './complaints.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Complaint.name, schema: ComplaintSchema }]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        return {
          secret: config.getOrThrow<string>('JWT_SECRET'),
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  // Register the static admin path before the student :id route.
  controllers: [AdminComplaintsController, ComplaintsController],
  providers: [CampusTokenGuard, ComplaintsService],
})
export class ComplaintsModule {}
