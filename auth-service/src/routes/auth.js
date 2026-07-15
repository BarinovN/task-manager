const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_key';

// 1. РЕГИСТРАЦИЯ
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, role } = req.body;

    // Проверяем, существует ли пользователь
    const userExists = await User.findOne({ $or: [{ email }, { username }] });
    if (userExists) {
      return res.status(400).json({ message: 'Пользователь с таким email или username уже существует' });
    }

    // Хешируем пароль
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Создаем пользователя
    const newUser = new User({
      username,
      email,
      password: hashedPassword,
      role: role || 'user'
    });

    await newUser.save();
    res.status(201).json({ message: 'Пользователь успешно зарегистрирован' });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка сервера при регистрации', error: error.message });
  }
});

// 2. ВХОД (АВТОРИЗАЦИЯ)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Ищем пользователя
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Неверный email или пароль' });
    }

    // Проверяем пароль
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Неверный email или пароль' });
    }

    // Создаем JWT-токен
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка сервера при входе', error: error.message });
  }
});

// 3. ВАЛИДАЦИЯ ТОКЕНА
router.get('/verify', async (req, res) => {
  const token = req.headers['authorization']?.split(' ')[1];

  if (!token) {
    return res.status(401).json({ valid: false, message: 'Токен отсутствует' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    res.json({ valid: true, user: decoded });
  } catch (error) {
    res.status(401).json({ valid: false, message: 'Невалидный токен' });
  }
});

// Получить список подчиненных из ВСЕХ групп, где пользователь является лидером
router.get('/my-subordinates', async (req, res) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Токен отсутствует' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const Group = require('../models/Group');
    
    // Находим ВСЕ группы, где текущий пользователь — руководитель
    const groups = await Group.find({ leader: decoded.userId }).populate('members', 'username email');
    
    // Объединяем подчиненных из всех групп, исключая дубликаты
    const allMembersMap = {};
    groups.forEach(group => {
      group.members.forEach(member => {
        allMembersMap[member._id] = member;
      });
    });

    const uniqueMembers = Object.values(allMembersMap);
    res.json(uniqueMembers);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка получения подчиненных', error: error.message });
  }
});

module.exports = router;