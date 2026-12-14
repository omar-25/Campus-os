const { io } = require('socket.io-client');
const { JwtService } = require('@nestjs/jwt');
const readline = require('node:readline');

const studentId = process.argv[2] || 'ST001';
const roomId = '6b1be725acb2ef41cbdb8c5e';

const jwtService = new JwtService({
  secret: process.env.JWT_SECRET,
});

const token = jwtService.sign(
  { sub: studentId, roles: ['student'] },
  { expiresIn: '1h', algorithm: 'HS256' },
);

const socket = io('http://localhost:4002', {
  transports: ['websocket'],
  auth: { token },
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

let joined = false;

socket.on('connected', (data) => {
  console.log('Authenticated:', data.studentId);

  socket.emit('joinRoom', { roomId }, (response) => {
    console.log('Join response:', response);

    joined = response?.success === true;

    if (joined) {
      console.log('Type a message and press Enter:');
    }
  });
});

socket.on('newMessage', (message) => {
  console.log(`${message.senderId}: ${message.content}`);
});

socket.on('exception', (error) => {
  console.log('Server error:', error);
});

socket.on('connect_error', (error) => {
  console.log('Connection error:', error.message);
});

socket.on('disconnect', (reason) => {
  joined = false;
  console.log('Disconnected:', reason);
});

rl.on('line', (content) => {
  if (!joined) {
    console.log('You have not joined the room yet.');
    return;
  }

  socket.emit(
    'sendMessage',
    { roomId, content },
    (response) => {
      console.log('Send response:', response);
    },
  );
});

rl.on('close', () => {
  socket.disconnect();
});