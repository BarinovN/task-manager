import React, { useState, useEffect } from 'react';
import axios from 'axios';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { io } from 'socket.io-client';

function App() {
  // Авторизация
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user')) || null);

  // Стейты вкладок
  const [activeTab, setActiveTab] = useState('kanban');

  // Стейты форм авторизации
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  
  // Стейты для модального окна отчета
  const [reportModalTask, setReportModalTask] = useState(null); // Хранит задачу, для которой пишется отчет
  const [reportText, setReportText] = useState(''); // Текущий текст отчета в редакторе модалки

  // Стейты Канбана
  const [boards, setBoards] = useState([]);
  const [currentBoard, setCurrentBoard] = useState(null);
  const [columns, setColumns] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskDeadline, setNewTaskDeadline] = useState('');
  
  // Управление колонками
  const [newColumnTitle, setNewColumnTitle] = useState('');
  const [isCreateColumnOpen, setIsCreateColumnOpen] = useState(false);

  const [activeColumnId, setActiveColumnId] = useState(null);
  const [isCreateBoardOpen, setIsCreateBoardOpen] = useState(false);

  // Стейты подчиненных
  const [subordinates, setSubordinates] = useState([]);
  const [selectedPerformer, setSelectedPerformer] = useState('');
  const [inviteUserId, setInviteUserId] = useState('');

  // Стейты Админки
  const [allUsers, setAllUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedLeader, setSelectedLeader] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [editingGroupId, setEditingGroupId] = useState(null);

  // Сокеты
  const [socket, setSocket] = useState(null);

  // Настройка динамических заголовков для инстанса axios
  const api = axios.create({
    baseURL: 'http://localhost:5002/api/kanban'
  });

  // Добавляем перехватчик (interceptor), чтобы токен всегда был актуальным при отправке
  api.interceptors.request.use((config) => {
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  }, (error) => {
    return Promise.reject(error);
  });

  // Также создаем отдельный инстанс для сервиса авторизации/администрирования
  const authApi = axios.create({
    baseURL: 'http://localhost:5001/api'
  });

  authApi.interceptors.request.use((config) => {
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  }, (error) => {
    return Promise.reject(error);
  });

  // Запрос разрешений на уведомления
  useEffect(() => {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    }
  }, []);

  // Инициализация WebSocket-подключения
  useEffect(() => {
    if (token && user) {
      const newSocket = io('http://localhost:5002', {
        transports: ['websocket', 'polling']
      });

      newSocket.on('connect', () => {
        console.log('Подключено к WebSocket серверу');
        const currentUserId = user.id || user.userId || user._id;
        newSocket.emit('register_user', currentUserId);
      });

      newSocket.on('task_assigned', (data) => {
        showBrowserNotification(data);
      });

      setSocket(newSocket);

      return () => {
        newSocket.disconnect();
      };
    }
  }, [token, user]);

  const showBrowserNotification = (data) => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      const formattedDeadline = data.deadline 
        ? new Date(data.deadline).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) 
        : 'Не указан';

      const options = {
        body: `Создатель: ${data.creatorName}\nДедлайн: ${formattedDeadline}`,
        requireInteraction: true
      };

      const notification = new Notification(`Новая задача: "${data.title}"`, options);
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    }
  };

  useEffect(() => {
    if (token) {
      fetchBoards();
      if (user?.role === 'admin') fetchAdminData();
      
      authApi.get('/auth/my-subordinates')
        .then(res => setSubordinates(res.data))
        .catch(err => console.error('Ошибка получения подчиненных:', err));
    }
  }, [token, user]);

  useEffect(() => {
    if (currentBoard) fetchBoardStructure(currentBoard._id);
  }, [currentBoard]);

  // --- ЗАПРОСЫ КАНБАНА ---
  const fetchBoards = async () => {
    try {
      const res = await api.get('/boards');
      setBoards(res.data);
      if (res.data.length > 0 && !currentBoard) {
        setCurrentBoard(res.data[0]);
      }
    } catch (err) { 
      console.error('Ошибка получения досок:', err); 
    }
  };

  const fetchBoardStructure = async (boardId) => {
    try {
      const res = await api.get(`/boards/${boardId}/structure`);
      setColumns(res.data.columns || []);
      setTasks(res.data.tasks || []);
    } catch (err) { 
      console.error('Ошибка загрузки структуры доски:', err); 
    }
  };

  const handleInviteUser = async (e) => {
    e.preventDefault();
    if (!inviteUserId || !currentBoard) return;
    try {
      await api.post(`/boards/${currentBoard._id}/invite`, { userId: inviteUserId });
      alert('Сотрудник успешно добавлен на доску!');
      await fetchBoards(); 
      setInviteUserId('');
    } catch (err) { alert('Не удалось пригласить пользователя'); }
  };

  // --- УПРАВЛЕНИЕ КОЛОНКАМИ ---
  const handleCreateColumn = async (e) => {
    e.preventDefault();
    if (!newColumnTitle.trim() || !currentBoard) return;
    try {
      const res = await api.post('/columns', {
        title: newColumnTitle,
        boardId: currentBoard._id
      });
      setColumns([...columns, res.data]);
      setNewColumnTitle('');
      setIsCreateColumnOpen(false);
    } catch (err) {
      console.error(err);
      alert('Не удалось создать раздел.');
    }
  };

  const handleDeleteColumn = async (columnId, columnTitle) => {
    if (!window.confirm(`Вы уверены, что хотите удалить раздел "${columnTitle}"? Все задачи внутри него также будут удалены!`)) return;
    try {
      await api.delete(`/columns/${columnId}`);
      setColumns(columns.filter(col => col._id !== columnId));
      setTasks(tasks.filter(t => t.columnId !== columnId));
    } catch (err) {
      console.error(err);
      alert('Не удалось удалить раздел');
    }
  };

  // --- ЗАПРОСЫ АДМИНКИ ---
  const fetchAdminData = async () => {
    try {
      const usersRes = await authApi.get('/admin/users');
      const groupsRes = await authApi.get('/admin/groups');
      setAllUsers(usersRes.data);
      setGroups(groupsRes.data);
    } catch (err) { console.error('Ошибка загрузки данных админа:', err); }
  };

  const handleToggleRole = async (userId, currentRole) => {
    const newRole = currentRole === 'admin' ? 'user' : 'admin';
    try {
      await authApi.put(`/admin/users/${userId}/role`, { role: newRole });
      fetchAdminData();
    } catch (err) { console.error(err); }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim() || !selectedLeader) return alert('Укажите название и начальника группы');
    try {
      if (editingGroupId) {
        await authApi.put(`/admin/groups/${editingGroupId}`, {
          name: newGroupName, leaderId: selectedLeader, memberIds: selectedMembers
        });
        setEditingGroupId(null);
      } else {
        await authApi.post('/admin/groups', {
          name: newGroupName, leaderId: selectedLeader, memberIds: selectedMembers
        });
      }
      setNewGroupName(''); setSelectedLeader(''); setSelectedMembers([]); fetchAdminData();
    } catch (err) { console.error(err); }
  };

  const handleDeleteGroup = async (groupId) => {
    if (!window.confirm('Вы уверены?')) return;
    try {
      await authApi.delete(`/admin/groups/${groupId}`);
      fetchAdminData();
      if (editingGroupId === groupId) handleCancelEdit();
    } catch (err) { console.error(err); }
  };

  const handleStartEditGroup = (group) => {
    setEditingGroupId(group._id);
    setNewGroupName(group.name);
    setSelectedLeader(group.leader?._id || '');
    setSelectedMembers(group.members.map(m => m._id));
  };

  const handleCancelEdit = () => {
    setEditingGroupId(null);
    setNewGroupName('');
    setSelectedLeader('');
    setSelectedMembers([]);
  };

  const handleMemberCheckboxChange = (userId) => {
    if (selectedMembers.includes(userId)) {
      setSelectedMembers(selectedMembers.filter(id => id !== userId));
    } else {
      setSelectedMembers([...selectedMembers, userId]);
    }
  };

  // --- ХЭНДЛЕРЫ АВТОРИЗАЦИИ ---
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError(''); setAuthMessage('');
    try {
      if (isLogin) {
        const res = await axios.post('http://localhost:5001/api/auth/login', { email, password });
        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        setToken(res.data.token); 
        setUser(res.data.user);
      } else {
        const res = await axios.post('http://localhost:5001/api/auth/register', { username, email, password });
        setAuthMessage(res.data.message + ' Войдите.'); setIsLogin(true);
      }
    } catch (err) { setAuthError(err.response?.data?.message || 'Ошибка входа'); }
  };

  // --- ХЭНДЛЕРЫ КАНБАНА ---
  const handleCreateBoard = async (e) => {
    e.preventDefault();
    if (!newBoardTitle.trim()) return;
    try {
      const res = await api.post('/boards', { title: newBoardTitle });
      setBoards([...boards, res.data]); 
      setCurrentBoard(res.data); 
      setNewBoardTitle(''); 
      setIsCreateBoardOpen(false);
    } catch (err) { console.error('Ошибка создания доски:', err); }
  };
  
  const handleDeleteBoard = async (boardId) => {
    if (!currentBoard) return;
    if (!window.confirm(`Удалить доску "${currentBoard.title}"?`)) return;
    try {
      await api.delete(`/boards/${boardId}`);
      const updatedBoards = boards.filter(b => b._id !== boardId);
      setBoards(updatedBoards);
      if (updatedBoards.length > 0) setCurrentBoard(updatedBoards[0]);
      else { setCurrentBoard(null); setColumns([]); setTasks([]); }
      alert('Доска успешно удалена');
    } catch (err) { alert('Не удалось удалить доску'); }
  };

  const handleSaveReport = async (taskId, text) => {
    try {
      const res = await api.put(`/tasks/${taskId}/report`, { report: text });
      // Обновляем состояние задач в реальном времени на клиенте
      setTasks(tasks.map(t => t._id === taskId ? { ...t, report: res.data.report } : t));
      alert('Отчет по задаче успешно сохранен!');
      setReportModalTask(null); // Закрываем модалку
      setReportText('');
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Не удалось сохранить отчет');
    }
  };
  
  const handleCreateTask = async (e, columnId) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      const res = await api.post('/tasks', { 
        title: newTaskTitle, 
        description: newTaskDescription,
        deadline: newTaskDeadline ? new Date(newTaskDeadline).toISOString() : null,
        columnId, 
        boardId: currentBoard._id,
        performerId: selectedPerformer || null
      });
      
      setTasks([...tasks, res.data]);
      if (selectedPerformer) await fetchBoards();

      setNewTaskTitle(''); setNewTaskDescription(''); setNewTaskDeadline(''); setSelectedPerformer(''); setActiveColumnId(null);
    } catch (err) { console.error(err); }
  };

  const handleDragStart = (e, taskId) => { e.dataTransfer.setData('text/plain', taskId); };
  const handleDragOver = (e) => e.preventDefault();
  const handleDrop = async (e, targetColumnId) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    const movingTask = tasks.find(t => t._id === taskId);
    if (!movingTask || movingTask.columnId === targetColumnId) return;

    const updatedTasks = tasks.map(t => t._id === taskId ? { ...t, columnId: targetColumnId } : t);
    setTasks(updatedTasks);
    try {
      await api.put(`/tasks/${taskId}/move`, { columnId: targetColumnId, order: 0 });
    } catch (err) { fetchBoardStructure(currentBoard._id); }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm('Удалить задачу?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      setTasks(tasks.filter(t => t._id !== taskId));
    } catch (err) { console.error(err); }
  };
  
  const handleLogout = () => {
    if (socket) {
      socket.disconnect();
    }
    setToken(''); setUser(null); setBoards([]); setCurrentBoard(null); setActiveTab('kanban');
    localStorage.clear();
  };

  const getDeadlineBadge = (deadlineStr, hasReport) => {
    // Если отчет уже написан, плашку дедлайна не показываем совсем
    if (hasReport) return null;
    
    if (!deadlineStr) return null;
    const deadline = new Date(deadlineStr);
    const now = new Date();
    const diffTime = deadline - now;
    const diffHours = diffTime / (1000 * 60 * 60);

    const formattedDate = deadline.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
    const formattedTime = deadline.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const displayString = `${formattedDate} ${formattedTime}`;

    let badgeClass = "bg-green-100 text-green-800 border-green-200";
    let textStatus = `До ${displayString}`;

    if (diffTime < 0) {
      badgeClass = "bg-red-100 text-red-800 border-red-300 font-bold animate-pulse";
      textStatus = `Просрочено (${displayString})`;
    } else if (diffHours <= 2) {
      badgeClass = "bg-red-500 text-white border-red-600 font-bold animate-bounce";
      textStatus = `Меньше 2 часов!`;
    } else if (diffHours <= 24) {
      badgeClass = "bg-amber-100 text-amber-800 border-amber-300 font-medium";
      textStatus = `Горит! До ${formattedTime}`;
    } else if (diffHours <= 72) {
      badgeClass = "bg-yellow-100 text-yellow-800 border-yellow-200";
      textStatus = `${Math.ceil(diffHours / 24)} дн. осталось`;
    }

    return <span className={`text-[10px] px-2 py-0.5 rounded-full border shadow-sm ${badgeClass}`}>⏱️ {textStatus}</span>;
  };

  const quillModules = {
    toolbar: [
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      ['clean']
    ],
  };

  const isBoardOwner = currentBoard && (currentBoard.owner === user?.id || currentBoard.owner === user?.userId);

  if (!token) {
    return (
      <div className="min-h-screen bg-gray-100 flex flex-col items-center justify-center p-4">
        <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
          <h2 className="text-2xl font-bold text-center mb-6">{isLogin ? 'Вход в систему' : 'Регистрация'}</h2>
          {authError && <div className="bg-red-100 text-red-600 p-3 rounded mb-4 text-sm">{authError}</div>}
          {authMessage && <div className="bg-green-100 text-green-600 p-3 rounded mb-4 text-sm">{authMessage}</div>}
          <form onSubmit={handleAuth} className="space-y-4">
            {!isLogin && <input type="text" placeholder="Имя" required value={username} onChange={e => setUsername(e.target.value)} className="w-full px-3 py-2 border rounded" />}
            <input type="email" placeholder="Email" required value={email} onChange={e => setEmail(e.target.value)} className="w-full px-3 py-2 border rounded" />
            <input type="password" placeholder="Пароль" required value={password} onChange={e => setPassword(e.target.value)} className="w-full px-3 py-2 border rounded" />
            <button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2 rounded">{isLogin ? 'Войти' : 'Создать аккаунт'}</button>
          </form>
          <button onClick={() => setIsLogin(!isLogin)} className="w-full text-center text-sm text-indigo-600 mt-4 underline">{isLogin ? 'Зарегистрироваться' : 'Есть аккаунт? Войти'}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Шапка */}
      <header className="bg-white shadow px-6 py-4 flex justify-between items-center">
        <div className="flex items-center space-x-6">
          <h1 className="text-xl font-bold text-indigo-600 mr-4">Task Manager</h1>
          <button onClick={() => setActiveTab('kanban')} className={`pb-1 font-medium ${activeTab === 'kanban' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-500'}`}>Канбан-доска</button>
          {user?.role === 'admin' && (
            <button onClick={() => setActiveTab('admin')} className={`pb-1 font-medium ${activeTab === 'admin' ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-500'}`}>Админ-панель</button>
          )}
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-600">Вы вошли как: <b>{user.username}</b> ({user.role})</span>
          <button onClick={handleLogout} className="bg-red-500 text-white px-3 py-1 text-sm rounded hover:bg-red-600">Выйти</button>
        </div>
      </header>

      {/* КАНБАН-ДОСКА */}
      {activeTab === 'kanban' && (
        <main className="flex-1 p-6">
          <div className="mb-6 flex flex-wrap items-center gap-4 bg-white p-3 rounded shadow-sm">
            {boards.length > 0 && (
              <div className="flex items-center space-x-2">
                <label className="text-sm text-gray-600 font-medium">Активная доска:</label>
                <select value={currentBoard?._id || ''} onChange={e => setCurrentBoard(boards.find(b => b._id === e.target.value))} className="border p-1 rounded bg-white text-sm">
                  {boards.map(b => <option key={b._id} value={b._id}>{b.title}</option>)}
                </select>
                {isBoardOwner && (
                  <button onClick={() => handleDeleteBoard(currentBoard._id)} className="text-xs bg-red-100 text-red-600 hover:bg-red-200 px-2 py-1 rounded font-medium transition">Удалить доску </button>
                )}
              </div>
            )}
            <button onClick={() => setIsCreateBoardOpen(true)} className="bg-green-600 text-white px-3 py-1 text-xs rounded hover:bg-green-700 transition font-medium">+ Создать доску</button>
            {currentBoard && (
              <form onSubmit={handleInviteUser} className="flex items-center space-x-2 bg-gray-100 p-1 rounded border ml-auto">
                <select value={inviteUserId} onChange={e => setInviteUserId(e.target.value)} className="text-xs p-1 bg-white border rounded">
                  <option value=""> Пригласить на доску </option>
                  {(user?.role === 'admin' ? allUsers : subordinates)
                    .filter(u => u._id !== (user.userId || user.id || user._id))
                    .map(u => <option key={u._id} value={u._id}>{u.username}</option>)
                  }
                </select>
                <button type="submit" className="bg-indigo-600 text-white px-2 py-1 text-xs rounded hover:bg-indigo-700 font-bold">+</button>
              </form>
            )}
          </div>

          {isCreateBoardOpen && (
            <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50">
              <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-sm border">
                <h3 className="text-base font-bold text-gray-800 mb-4">Создание новой доски</h3>
                <form onSubmit={handleCreateBoard} className="space-y-4">
                  <input type="text" placeholder="Введите название доски" autoFocus required value={newBoardTitle} onChange={e => setNewBoardTitle(e.target.value)} className="w-full border p-2 text-sm rounded" />
                  <div className="flex justify-end space-x-2">
                    <button type="button" onClick={() => { setIsCreateBoardOpen(false); setNewBoardTitle(''); }} className="bg-gray-200 text-gray-700 px-3 py-1.5 text-xs rounded">Отмена</button>
                    <button type="submit" className="bg-indigo-600 text-white px-4 py-1.5 text-xs rounded">Создать</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {boards.length === 0 ? (
            <div className="bg-white p-6 rounded shadow max-w-sm mx-auto text-center mt-12">
              <h3 className="font-semibold text-lg mb-2">У вас пока нет доступных досок</h3>
            </div>
          ) : (
            <div className="flex items-start gap-6 overflow-x-auto pb-4 custom-scrollbar">
              {columns.map(col => (
                <div key={col._id} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, col._id)} className="bg-gray-200 p-4 rounded-lg min-w-[300px] max-w-[300px] flex-shrink-0 min-h-[450px]">
                  
                  {/* Шапка колонки c крестиком ✕ при наведении (группа group-hover) */}
                  <div className="flex justify-between items-center mb-3 px-1 group/col">
                    <h3 className="font-bold text-gray-700 truncate max-w-[85%]">{col.title}</h3>
                    {isBoardOwner && (
                      <button 
                        onClick={() => handleDeleteColumn(col._id, col.title)} 
                        className="text-gray-400 hover:text-red-500 opacity-0 group-hover/col:opacity-100 text-xs transition-opacity font-sans px-1"
                        title="Удалить раздел"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  
                  {/* Карточки задач */}
                  <div className="space-y-2 mb-4 max-h-[500px] overflow-y-auto pr-1">
                    {tasks.filter(t => t.columnId === col._id).map(task => {
                      const performer = (user?.role === 'admin' ? allUsers : subordinates).find(u => u._id === task.performerId);
                      
                      // Определяем роли относительно текущей задачи
                      const currentUserId = user.userId || user.id || user._id;
                      const isPerformer = task.performerId && task.performerId === currentUserId;

                      return (
                        <div key={task._id} draggable onDragStart={(e) => handleDragStart(e, task._id)} className="bg-white p-3 rounded shadow-sm flex flex-col group cursor-grab border-l-4 border-indigo-500 relative">
                          <div className="flex justify-between items-start gap-2">
                            <h4 className="font-medium text-gray-800 text-sm break-words flex-1">{task.title}</h4>
                            <button onClick={() => handleDeleteTask(task._id)} className="text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 text-xs transition-opacity">✕</button>
                          </div>
                          
                          {task.description && (
                            <div className="mt-1.5 text-xs text-gray-500 border-t pt-1.5 break-words prose max-w-none" dangerouslySetInnerHTML={{ __html: task.description }} />
                          )}

                          {/* ================= БЛОК ОТЧЕТА ПО ЗАДАЧЕ ================= */}
                          {isPerformer && (
                            <div className="mt-3 pt-2 border-t border-dashed border-gray-200">
                              <button
                                onClick={() => {
                                  setReportModalTask(task);
                                  setReportText(task.report || ''); // Инициализируем текст из задачи
                                }}
                                className="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold py-1.5 px-3 rounded transition flex items-center justify-center gap-1.5 border border-indigo-200"
                              >
                                 {task.report ? 'Редактировать отчет' : 'Добавить отчет'}
                              </button>
                            </div>
                          )}

                          {/* Для руководителя и других участников: Отображение готового отчета */}
                          {!isPerformer && task.report && (
                            <div className="mt-3 pt-2.5 border-t border-dashed border-indigo-100 bg-indigo-50/50 p-2 rounded-md">
                              <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1"> Отчет исполнителя:</label>
                              <div className="text-xs text-gray-700 prose max-w-none font-normal break-words" dangerouslySetInnerHTML={{ __html: task.report }} />
                            </div>
                          )}
                          {/* ========================================================= */}

                          <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                            <div>
                              {task.performerId ? (
                                <span className="text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded font-medium"> {performer ? performer.username : 'Сотрудник'}</span>
                              ) : (
                                <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">Без исполнителя</span>
                              )}
                            </div>
                            <div>{getDeadlineBadge(task.deadline, !!task.report)}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Форма добавления новой задачи */}
                  {activeColumnId === col._id ? (
                    <form onSubmit={(e) => handleCreateTask(e, col._id)} className="space-y-3 bg-white p-3 rounded shadow-sm max-w-full overflow-hidden">
                      <input type="text" autoFocus required value={newTaskTitle} onChange={e => setNewTaskTitle(e.target.value)} className="w-full p-2 border rounded text-sm focus:ring-1 focus:ring-indigo-500" placeholder="Название задачи" />
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">📅 Назначить дедлайн :</label>
                        <input type="datetime-local" value={newTaskDeadline} onChange={e => setNewTaskDeadline(e.target.value)} className="w-full p-1.5 border rounded text-xs text-gray-700 bg-gray-50" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Описание задачи:</label>
                        <div className="bg-white rounded border overflow-hidden">
                          <ReactQuill theme="snow" value={newTaskDescription} onChange={setNewTaskDescription} modules={quillModules} placeholder="Описание задачи" className="text-sm min-h-[80px]" />
                        </div>
                      </div>
                      {subordinates.length > 0 && (
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-0.5">Исполнитель:</label>
                          <select value={selectedPerformer} onChange={e => setSelectedPerformer(e.target.value)} className="w-full p-1 text-xs border rounded bg-gray-50">
                            <option value=""> Себе (По умолчанию) </option>
                            {subordinates.map(sub => <option key={sub._id} value={sub._id}>{sub.username}</option>)}
                          </select>
                        </div>
                      )}
                      <div className="flex space-x-2 pt-2 border-t">
                        <button type="submit" className="bg-green-600 text-white px-3 py-1 text-xs rounded font-medium">ОК</button>
                        <button type="button" onClick={() => { setActiveColumnId(null); setSelectedPerformer(''); setNewTaskDescription(''); setNewTaskDeadline(''); }} className="bg-gray-400 text-white px-3 py-1 text-xs rounded font-medium">Отмена</button>
                      </div>
                    </form>
                  ) : <button onClick={() => setActiveColumnId(col._id)} className="w-full text-left text-sm text-gray-500 p-1 hover:bg-gray-300 rounded">+ Добавить задачу</button>}
                </div>
              ))}

              {/* Кнопка создания колонки */}
              {isBoardOwner && (
                <div className="min-w-[260px] max-w-[260px] flex-shrink-0">
                  {isCreateColumnOpen ? (
                    <form onSubmit={handleCreateColumn} className="bg-gray-200 p-3 rounded-lg space-y-2 border border-gray-300">
                      <input 
                        type="text" placeholder="Название раздела" 
                        autoFocus required 
                        value={newColumnTitle} onChange={e => setNewColumnTitle(e.target.value)}
                        className="w-full p-2 border rounded text-xs"
                      />
                      <div className="flex space-x-2">
                        <button type="submit" className="bg-indigo-600 text-white text-xs px-3 py-1 rounded font-medium hover:bg-indigo-700">Создать</button>
                        <button type="button" onClick={() => { setIsCreateColumnOpen(false); setNewColumnTitle(''); }} className="bg-gray-400 text-white text-xs px-3 py-1 rounded font-medium hover:bg-gray-500">Отмена</button>
                      </div>
                    </form>
                  ) : (
                    <button 
                      onClick={() => setIsCreateColumnOpen(true)}
                      className="w-full bg-gray-200 hover:bg-gray-300 text-gray-600 font-medium text-sm p-3 rounded-lg border border-dashed border-gray-400 text-center transition flex items-center justify-center gap-2"
                    >
                      <span>+ Добавить новый раздел</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {/* АДМИН-ПАНЕЛЬ */}
      {activeTab === 'admin' && user?.role === 'admin' && (
        <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h2 className="text-lg font-bold text-gray-800 mb-4">Все пользователи системы</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b bg-gray-50 text-gray-600"><th className="p-2">Имя</th><th className="p-2">Email</th><th className="p-2">Роль</th><th className="p-2">Действие</th></tr>
                </thead>
                <tbody>
                  {allUsers.map(u => (
                    <tr key={u._id} className="border-b hover:bg-gray-50">
                      <td className="p-2 font-medium">{u.username}</td>
                      <td className="p-2 text-gray-600">{u.email}</td>
                      <td className="p-2"><span className={`px-2 py-0.5 rounded text-xs font-semibold ${u.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-700'}`}>{u.role}</span></td>
                      <td className="p-2">
                        <button onClick={() => handleToggleRole(u._id, u.role)} className="text-indigo-600 hover:underline text-xs">Изменить роль</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white p-6 rounded-lg shadow-sm border-t-4 border-indigo-500">
              <h2 className="text-lg font-bold text-gray-800 mb-4">
                {editingGroupId ? 'Редактировать рабочую группу' : 'Создать рабочую группу (Иерархию)'}
              </h2>
              <form onSubmit={handleCreateGroup} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-600 uppercase mb-1">Название группы</label>
                  <input type="text" placeholder=" " value={newGroupName} onChange={e => setNewGroupName(e.target.value)} className="w-full border p-2 rounded text-sm" />
                </div>
                
                <div>
                  <label className="block text-xs font-medium text-gray-600 uppercase mb-1">Начальник группы</label>
                  <select value={selectedLeader} onChange={e => setSelectedLeader(e.target.value)} className="w-full border p-2 rounded text-sm bg-white">
                    <option value=""> Выберите руководителя </option>
                    {allUsers.map(u => <option key={u._id} value={u._id}>{u.username} ({u.email})</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 uppercase mb-1">Подчиненные (члены группы)</label>
                  <div className="border rounded p-2 max-h-32 overflow-y-auto space-y-1 bg-gray-50">
                    {allUsers.filter(u => u._id !== selectedLeader).map(u => (
                      <label key={u._id} className="flex items-center space-x-2 text-sm cursor-pointer">
                        <input type="checkbox" checked={selectedMembers.includes(u._id)} onChange={() => handleMemberCheckboxChange(u._id)} />
                        <span>{u.username}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex space-x-2">
                  <button type="submit" className="flex-1 bg-green-600 hover:bg-green-700 text-white font-medium py-2 rounded text-sm transition">
                    {editingGroupId ? 'Сохранить изменения' : 'Сформировать группу'}
                  </button>
                  {editingGroupId && (
                    <button type="button" onClick={handleCancelEdit} className="bg-gray-400 hover:bg-gray-500 text-white font-medium py-2 px-4 rounded text-sm transition">
                      Отмена
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="bg-white p-6 rounded-lg shadow-sm">
              <h2 className="text-lg font-bold text-gray-800 mb-4">Текущие структуры отделов</h2>
              {groups.length === 0 ? <p className="text-sm text-gray-500">Группы еще не сформированы.</p> : (
                <div className="space-y-4">
                  {groups.map(g => (
                    <div key={g._id} className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg flex justify-between items-start">
                      <div className="flex-1">
                        <h4 className="font-bold text-indigo-900">{g.name}</h4>
                        <p className="text-xs text-gray-600 mt-1">Руководитель: <b className="text-gray-900">{g.leader?.username}</b> ({g.leader?.email})</p>
                        <div className="text-xs text-gray-600 mt-2">
                          <span className="block font-medium text-gray-700">Подчиненные сотрудники:</span>
                          {g.members.length === 0 ? 'Нет сотрудников' : (
                            <ul className="list-disc list-inside pl-1 text-gray-900">
                              {g.members.map(m => <li key={m._id}>{m.username}</li>)}
                            </ul>
                          )}
                        </div>
                      </div>
                      <div className="flex space-x-2 ml-2">
                        <button onClick={() => handleStartEditGroup(g)} className="text-indigo-600 hover:text-indigo-900 text-xs bg-white border border-indigo-200 px-2 py-1 rounded shadow-sm">Редактировать</button>
                        <button onClick={() => handleDeleteGroup(g._id)} className="text-red-600 hover:text-red-900 text-xs bg-white border border-red-200 px-2 py-1 rounded shadow-sm">Удалить</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>
      )}
    {/* МОДАЛЬНОЕ ОКНО ДОБАВЛЕНИЯ/РЕДАКТИРОВАНИЯ ОТЧЕТА */}
      {reportModalTask && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Шапка модального окна */}
            <div className="bg-gray-50 px-6 py-4 border-b flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">Отчет по задаче</span>
                <h3 className="text-base font-bold text-gray-800 truncate mt-0.5">{reportModalTask.title}</h3>
              </div>
              <button 
                onClick={() => { setReportModalTask(null); setReportText(''); }}
                className="text-gray-400 hover:text-gray-600 font-sans text-xl p-1"
              >
                ✕
              </button>
            </div>

            {/* Тело модального окна */}
            <div className="p-6 overflow-y-auto space-y-4">
              {reportModalTask.description && (
                <div className="bg-gray-50 p-3 rounded-md border text-xs text-gray-600">
                  <span className="font-bold block mb-1 text-[10px] uppercase text-gray-400">Описание задачи:</span>
                  <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: reportModalTask.description }} />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-2">
                  Результат выполнения задачи:
                </label>
                <div className="bg-white rounded border overflow-hidden">
                  <ReactQuill 
                    theme="snow" 
                    value={reportText} 
                    onChange={setReportText}
                    modules={quillModules} 
                    placeholder="Отчет по выполненной задаче" 
                    className="text-sm min-h-[180px]"
                  />
                </div>
              </div>
            </div>

            {/* Подвал с кнопками */}
            <div className="bg-gray-50 px-6 py-4 border-t flex justify-end space-x-3">
              <button 
                type="button" 
                onClick={() => { setReportModalTask(null); setReportText(''); }} 
                className="bg-gray-200 hover:bg-gray-300 text-gray-700 px-4 py-2 text-xs font-semibold rounded transition"
              >
                Отмена
              </button>
              <button 
                type="button" 
                onClick={() => handleSaveReport(reportModalTask._id, reportText)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 text-xs font-semibold rounded transition shadow-sm"
              >
                Сохранить отчет
              </button>
            </div>

          </div>
        </div>
      )}
	</div>
  );
}

export default App;