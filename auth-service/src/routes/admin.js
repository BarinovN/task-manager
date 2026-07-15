const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Group = require('../models/Group');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_key';

// Middleware для проверки прав Администратора
const adminMiddleware = async (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Токен отсутствует' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'admin') {
      return res.status(403).json({ message: 'Доступ запрещен. Требуются права администратора.' });
    }
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Невалидный токен' });
  }
};

// Применяем middleware ко всем эндпоинтам админки
router.use(adminMiddleware);

// 1. Получить список всех пользователей системы
router.get('/users', async (req, res) => {
  try {
    const users = await User.find({}, '-password'); // Исключаем пароли из выдачи
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка получения пользователей' });
  }
});

// 2. Изменить роль пользователю
router.put('/users/:userId/role', async (req, res) => {
  try {
    const { userId } = req.params;
    const { role } = req.body; // 'user' или 'admin'

    const updatedUser = await User.findByIdAndUpdate(userId, { role }, { new: true }).select('-password');
    res.json(updatedUser);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка обновления роли' });
  }
});

// 3. Создать группу (Назначить начальника и добавить подчиненных)
router.post('/groups', async (req, res) => {
  try {
    const { name, leaderId, memberIds } = req.body;

    const newGroup = new Group({
      name,
      leader: leaderId,
      members: memberIds || []
    });

    const savedGroup = await newGroup.save();
    res.status(201).json(savedGroup);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при создании группы', error: error.message });
  }
});

// 4. Получить список всех групп
router.get('/groups', async (req, res) => {
  try {
    const groups = await Group.find().populate('leader', 'username email').populate('members', 'username email');
    res.json(groups);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка получения групп' });
  }
});

// 5. Удалить рабочую группу
router.delete('/groups/:groupId', async (req, res) => {
  try {
    const { groupId } = req.params;
    await Group.findByIdAndDelete(groupId);
    res.json({ message: 'Рабочая группа успешно удалена' });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при удалении группы', error: error.message });
  }
});

// 6. Редактировать состав группы (изменить лидера и список подчиненных)
router.put('/groups/:groupId', async (req, res) => {
  try {
    const { groupId } = req.params;
    const { name, leaderId, memberIds } = req.body;

    const updatedGroup = await Group.findByIdAndUpdate(
      groupId,
      { name, leader: leaderId, members: memberIds },
      { new: true }
    ).populate('leader', 'username email').populate('members', 'username email');

    res.json(updatedGroup);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при обновлении группы', error: error.message });
  }
});

module.exports = router;