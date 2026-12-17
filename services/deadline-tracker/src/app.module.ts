import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { ScheduleModule } from "@nestjs/schedule";
import { DeadlinesModule } from "./deadlines/deadlines.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get("DEADLINE_MONGO_URI", "mongodb://127.0.0.1:27017"),
        dbName: "cluster0",
        serverSelectionTimeoutMS: 3000,
        retryAttempts: 3,
      }),
    }),
    ScheduleModule.forRoot(),
    DeadlinesModule,
  ],
})
export class AppModule {}
