const axios = require('axios');

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || 'http://auth-service:5001';

module.exports = async (req, res, next) => {
  const token = req.headers['authorization'];

  if (!token) {
    return res.status(401).json({ message: 'Доступ запрещен. Токен отсутствует.' });
  }

  try {
    // Делаем внутренний запрос в auth-service для проверки токена
    const response = await axios.get(`${AUTH_SERVICE_URL}/api/auth/verify`, {
      headers: { Authorization: token }
    });

    if (response.data.valid) {
      // Сохраняем данные пользователя в объект запроса
      req.user = response.data.user; 
      next();
    } else {
      return res.status(401).json({ message: 'Неверный или просроченный токен.' });
    }
  } catch (error) {
    return res.status(401).json({ 
      message: 'Ошибка авторизации через внешний сервис', 
      error: error.response?.data?.message || error.message 
    });
  }
};