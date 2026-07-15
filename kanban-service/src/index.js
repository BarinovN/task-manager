const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http'); // Node.js HTTP сервер
const { Server } = require('socket.io'); // Socket.IO сервер
const kanbanRoutes = require('./routes/kanban');

const app = express();
const PORT = process.env.PORT || 5002;
const MONGO_URI = process.env.MONGO_URI;

app.use(cors());
app.use(express.json());

// Создаем HTTP-сервер на базе инстанса express
const server = http.createServer(app);

// Инициализируем Socket.IO
const io = new Server(server, {
  cors: {
    origin: "*", // Позволяет подключаться с любого хоста фронтенда
    methods: ["GET", "POST"]
  }
});

const userSockets = {}; // Хранилище: { userId: socketId }

io.on('connection', (socket) => {
  socket.on('register_user', (userId) => {
    if (userId) {
      userSockets[userId] = socket.id;
      socket.userId = userId;
      console.log(`Пользователь зарегистрирован в сокетах: ID=${userId}, SocketID=${socket.id}`);
    }
  });

  socket.on('disconnect', () => {
    if (socket.userId && userSockets[socket.userId] === socket.id) {
      delete userSockets[socket.userId];
      console.log(`Пользователь ${socket.userId} отключился`);
    }
  });
});

// Сохраняем в контекст Express, чтобы иметь доступ из роутера
app.set('io', io);
app.set('userSockets', userSockets);

app.use('/api/kanban', kanbanRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'kanban-service' });
});

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log('Kanban Service успешно подключился к MongoDB');
    // Запускаем server.listen вместо app.listen!
    server.listen(PORT, () => console.log(`Kanban Service запущен на порту ${PORT}`));
  })
  .catch(err => {
    console.error('Ошибка подключения к MongoDB в Kanban Service:', err);
    process.exit(1);
  });