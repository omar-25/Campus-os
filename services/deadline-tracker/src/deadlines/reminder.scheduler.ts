import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DeadlinesService } from "./deadlines.service.js";

@Injectable()
export class ReminderScheduler {
  constructor(private readonly deadlines: DeadlinesService) {}

  @Cron("*/15 * * * * *", {
    name: "deadline-reminders",
    waitForCompletion: true,
  })
  async raiseReminders() {
    await this.deadlines.raiseDueReminders();
  }
}
