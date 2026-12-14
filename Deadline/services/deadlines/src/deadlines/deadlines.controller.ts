import {
  Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Patch, Post, Put, UseGuards,
} from '@nestjs/common';
import { StudentId, StudentTokenGuard } from '../auth/student-token.guard';
import { SaveDeadlineDto, SetCompletionDto } from './deadline.dto';
import { DeadlinesService } from './deadlines.service';

@Controller('deadlines')
@UseGuards(StudentTokenGuard)
export class DeadlinesController {
  constructor(private readonly deadlines: DeadlinesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@StudentId() studentId: string) {
    return this.deadlines.list(studentId);
  }

  @Post()
  create(@StudentId() studentId: string, @Body() body: SaveDeadlineDto) {
    return this.deadlines.create(studentId, body);
  }

  @Put(':id')
  update(@StudentId() studentId: string, @Param('id') id: string, @Body() body: SaveDeadlineDto) {
    return this.deadlines.update(studentId, id, body);
  }

  @Patch(':id/completion')
  setCompletion(@StudentId() studentId: string, @Param('id') id: string, @Body() body: SetCompletionDto) {
    return this.deadlines.setCompletion(studentId, id, body.completed);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@StudentId() studentId: string, @Param('id') id: string) {
    return this.deadlines.remove(studentId, id);
  }
}
