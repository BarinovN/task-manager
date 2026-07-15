const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const User = require('./models/User');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 5001;
const MONGO_URI = process.env.MONGO_URI;

app.use(cors());
app.use(express.json());

// Подключаем роуты авторизации
app.use('/api/auth', authRoutes);

app.use('/api/admin', adminRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'auth-service' });
});

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('Auth Service успешно подключился к MongoDB');
    
    // Автоматическое создание админа из конфига
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    
    if (adminEmail && adminPassword) {
      const adminExists = await User.findOne({ email: adminEmail });
      if (!adminExists) {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(adminPassword, salt);
        
        await new User({
          username: 'admin',
          email: adminEmail,
          password: hashedPassword,
          role: 'admin'
        }).save();
        console.log(`[SEED] Администратор по умолчанию (${adminEmail}) успешно создан.`);
      }
    }

    app.listen(PORT, () => console.log(`Auth Service запущен на порту ${PORT}`));
  })
  .catch(err => {
    console.error('Ошибка подключения к MongoDB в Auth Service:', err);
    process.exit(1);
  });