import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { MongooseModule } from "@nestjs/mongoose";
import { StudentTokenGuard } from "../auth/student-token.guard.js";
import { Deadline, DeadlineSchema } from "./deadline.schema.js";
import { DeadlinesController } from "./deadlines.controller.js";
import { DeadlinesService } from "./deadlines.service.js";
import { ReminderScheduler } from "./reminder.scheduler.js";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Deadline.name, schema: DeadlineSchema },
    ]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        verifyOptions: { algorithms: ["HS256"] },
      }),
    }),
  ],
  controllers: [DeadlinesController],
  providers: [StudentTokenGuard, DeadlinesService, ReminderScheduler],
})
export class DeadlinesModule {}
