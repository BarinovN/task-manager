const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddleware');

const Board = require('../models/Board');
const Column = require('../models/Column');
const Task = require('../models/Task');

// Применяем middleware авторизации ко всем роутам ниже
router.use(authMiddleware);

// --- 1. ДОСКИ ---

// Создать доску
router.post('/boards', async (req, res) => {
  try {
    const { title } = req.body;
    const newBoard = new Board({
      title,
      owner: req.user.userId, // Извлекаем из токена, установленного в middleware
      allowedUsers: [req.user.userId] // Логично сразу добавить создателя и сюда
    });
    const savedBoard = await newBoard.save();

    // Сразу создадим дефолтные колонки для удобства
    const defaultColumns = ['Бэклог', 'В работе', 'Готово'];
    for (let i = 0; i < defaultColumns.length; i++) {
      await new Column({ title: defaultColumns[i], boardId: savedBoard._id, order: i }).save();
    }

    res.status(201).json(savedBoard);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при создании доски', error: error.message });
  }
});

// Получить все доски, доступные текущему пользователю (где он владелец ИЛИ приглашен)
router.get('/boards', async (req, res) => {
  try {
    const boards = await Board.find({
      $or: [
        { owner: req.user.userId },
        { allowedUsers: req.user.userId }
      ]
    });
    res.json(boards);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при получении досок', error: error.message });
  }
});

// Удалить доску (только для владельца) + каскадное удаление колонок и задач
router.delete('/boards/:boardId', async (req, res) => {
  try {
    const { boardId } = req.params;

    // Ищем доску
    const board = await Board.findById(boardId);
    if (!board) {
      return res.status(404).json({ message: 'Доска не найдена' });
    }

    // Проверяем, является ли текущий пользователь владельцем доски
    if (board.owner.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'У вас нет прав на удаление этой доски' });
    }

    // Удаляем саму доску
    await Board.findByIdAndDelete(boardId);

    // Каскадно удаляем все колонки и задачи, привязанные к этой доске
    await Column.deleteMany({ boardId });
    await Task.deleteMany({ boardId });

    res.json({ message: 'Доска и все её данные успешно удалены' });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при удалении доски', error: error.message });
  }
});

// --- 2. КОЛОНКИ ---

// Получить все колонки и задачи для конкретной доски
router.get('/boards/:boardId/structure', async (req, res) => {
  try {
    const { boardId } = req.params;
    const columns = await Column.find({ boardId }).sort('order');
    const tasks = await Task.find({ boardId }).sort('order');

    res.json({ columns, tasks });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при получении структуры доски', error: error.message });
  }
});

// Создать новую колонку
router.post('/columns', async (req, res) => {
  try {
    const { title, boardId } = req.body;
    if (!title || !boardId) {
      return res.status(400).json({ message: 'Название колонки и boardId обязательны' });
    }

    // Высчитываем order на основе количества уже имеющихся колонок
    const columnCount = await Column.countDocuments({ boardId });

    const newColumn = new Column({
      title,
      boardId,
      order: columnCount
    });

    const savedColumn = await newColumn.save();
    res.status(201).json(savedColumn);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при создании раздела', error: error.message });
  }
});

// Удалить колонку (раздел) + задачи внутри неё
router.delete('/columns/:columnId', async (req, res) => {
  try {
    const { columnId } = req.params;
    
    const column = await Column.findById(columnId);
    if (!column) {
      return res.status(404).json({ message: 'Раздел не найден' });
    }

    // Защита: удалять разделы может только создатель доски
    const board = await Board.findById(column.boardId);
    if (!board || board.owner.toString() !== req.user.userId) {
      return res.status(403).json({ message: 'Только владелец доски может удалять разделы' });
    }

    // Удаляем раздел
    await Column.findByIdAndDelete(columnId);
    // Каскадно вычищаем задачи, которые были в этом разделе
    await Task.deleteMany({ columnId });

    res.json({ message: 'Раздел и связанные задачи успешно удалены' });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при удалении раздела', error: error.message });
  }
});


// --- 3. ЗАДАЧИ ---

// Создать задачу
router.post('/tasks', async (req, res) => {
  try {
    const { title, description, deadline, columnId, boardId, performerId } = req.body;
    
    const newTask = new Task({
      title,
      description,
      deadline,
      columnId,
      boardId,
      performerId: performerId || null,
      ownerId: req.user.userId
    });
    const savedTask = await newTask.save();

    // Автоматическое добавление исполнителя на доску, если он назначен
    if (performerId) {
      await Board.findByIdAndUpdate(
        boardId,
        { $addToSet: { allowedUsers: performerId } }
      );

      // WebSocket-уведомление (если назначили не самому себе)
      if (performerId !== req.user.userId) {
        const io = req.app.get('io');
        const userSockets = req.app.get('userSockets');
        const targetSocketId = userSockets[performerId];

        if (io && targetSocketId) {
          io.to(targetSocketId).emit('task_assigned', {
            title: savedTask.title,
            creatorName: req.user.username || 'Руководитель',
            deadline: savedTask.deadline
          });
        }
      }
    }

    res.status(201).json(savedTask);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при создании задачи', error: error.message });
  }
});

// Перемещение задачи
router.put('/tasks/:taskId/move', async (req, res) => {
  try {
    const { taskId } = req.params;
    const { columnId, order } = req.body;

    const updatedTask = await Task.findByIdAndUpdate(
      taskId,
      { columnId, order },
      { new: true }
    );

    res.json(updatedTask);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при перемещении задачи', error: error.message });
  }
});

// Удалить задачу
router.delete('/tasks/:taskId', async (req, res) => {
  try {
    const { taskId } = req.params;
    await Task.findByIdAndDelete(taskId);
    res.json({ message: 'Задача успешно удалена' });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при удалении задачи', error: error.message });
  }
});

// Пригласить пользователя на доску
router.post('/boards/:boardId/invite', async (req, res) => {
  try {
    const { boardId } = req.params;
    const { userId } = req.body;

    if (!userId) return res.status(400).json({ message: 'Не указан ID пользователя' });

    const updatedBoard = await Board.findByIdAndUpdate(
      boardId,
      { $addToSet: { allowedUsers: userId } },
      { new: true }
    );

    res.json({ message: 'Пользователь успешно добавлен на доску', board: updatedBoard });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при приглашении на доску', error: error.message });
  }
});

// Сохранить отчет по задаче (Доступно только исполнителю задачи)
router.put('/tasks/:taskId/report', async (req, res) => {
  try {
    const { taskId } = req.params;
    const { report } = req.body;

    // Находим задачу в БД
    const task = await Task.findById(taskId);
    if (!task) {
      return res.status(404).json({ message: 'Задача не найдена' });
    }

    // Проверяем, является ли текущий авторизованный пользователь исполнителем этой задачи
    const currentUserId = req.user.userId;
    if (!task.performerId || task.performerId.toString() !== currentUserId) {
      return res.status(403).json({ message: 'Доступ запрещен. Только исполнитель задачи может отправлять отчет.' });
    }

    // Сохраняем отчет
    task.report = report;
    const updatedTask = await task.save();

    res.json(updatedTask);
  } catch (error) {
    res.status(500).json({ message: 'Ошибка при сохранении отчета', error: error.message });
  }
});

module.exports = router;