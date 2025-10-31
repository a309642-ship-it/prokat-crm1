import React, { useEffect, useState, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, Outlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts';

/*
  Полная одностраничная версия "Прокат CRM" (App.jsx)
  - Всё в одном файле, использует React + TailwindCSS + Framer Motion + Recharts
  - Хранение в localStorage
  - Авторизация (admin@example.com / admin123)
  - CRUD для: Прокат, Клиенты, Оборудование, Расходы, Ремонт, Списание, Приход
  - Редактирование — через универсальное модальное окно (анимация)
  - Добавление — через поля над таблицей
  - Поиск/фильтры, экспорт всей базы в CSV
  - Календарь — показывает даты выдачи/возврата (клики открывают запись)
  - Отчёты — таблица + графики (доходы/расходы/прибыль)

  Инструкции по запуску:
  1) Создайте React-проект (Vite рекомендован):
     npm create vite@latest prokat --template react
  2) Установите deps:
     npm install react-router-dom framer-motion recharts
  3) Добавьте Tailwind в проект (по инструкции Tailwind + Vite) или используйте свои стили.
  4) Замените src/App.jsx на этот файл и запустите dev-server.
*/

// ---------- Utilities: safe token encoding (handles Cyrillic/emoji) ----------
function encodeToken(obj) {
  try {
    const json = JSON.stringify(obj);
    const uri = encodeURIComponent(json);
    return btoa(uri);
  } catch (e) {
    console.error('encodeToken error', e);
    return null;
  }
}
function decodeToken(token) {
  try {
    const uri = atob(token);
    const json = decodeURIComponent(uri);
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

// ---------- Initial data helpers ----------
const STORAGE_KEYS = {
  rentals: 'prokat_rentals',
  clients: 'prokat_clients',
  equipment: 'prokat_equipment',
  expenses: 'prokat_expenses',
  repairs: 'prokat_repairs',
  writeoffs: 'prokat_writeoffs',
  arrivals: 'prokat_arrivals',
};

function load(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}
function save(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
}

// Seed small demo data if empty
function ensureSeed() {
  if (!localStorage.getItem(STORAGE_KEYS.clients)) {
    save(STORAGE_KEYS.clients, [
      { id: 1, name: 'Иван Иванов', phone: '+7 999 111-22-33', email: 'ivan@mail.ru' },
      { id: 2, name: 'Мария Петрова', phone: '+7 999 222-33-44', email: 'maria@mail.ru' }
    ]);
  }
  if (!localStorage.getItem(STORAGE_KEYS.equipment)) {
    save(STORAGE_KEYS.equipment, [
      { id: 1, name: 'Перфоратор Bosch', qty: 5, price: 800 },
      { id: 2, name: 'Генератор Honda', qty: 2, price: 1500 }
    ]);
  }
  if (!localStorage.getItem(STORAGE_KEYS.rentals)) {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24*3600*1000);
    const in3 = new Date(now.getTime() + 3*24*3600*1000);
    save(STORAGE_KEYS.rentals, [
      { id: 1, clientId: 1, equipmentId: 1, startDate: formatDateInput(tomorrow), endDate: formatDateInput(in3), status: 'in_rent', pricePerDay: 800, qty: 1 },
    ]);
  }
}

// ---------- Auth (simple) ----------
const USERS = [
  { email: 'admin@example.com', password: 'admin123', role: 'admin', name: 'Прокат Админ' }
];
function fakeLogin(email, password) {
  const u = USERS.find(x => x.email === email && x.password === password);
  if (!u) return null;
  const token = encodeToken({ email: u.email, role: u.role, name: u.name });
  localStorage.setItem('prokat_token', token);
  return token;
}
function fakeLogout() { localStorage.removeItem('prokat_token'); }
function getCurrentUser() {
  const t = localStorage.getItem('prokat_token');
  return t ? decodeToken(t) : null;
}

// ---------- React Context for Auth ----------
const AuthContext = React.createContext();
function AuthProvider({ children }) {
  const [user, setUser] = useState(getCurrentUser());
  const login = (email, password) => {
    const tok = fakeLogin(email, password);
    if (!tok) return false;
    setUser(getCurrentUser());
    return true;
  };
  const logout = () => { fakeLogout(); setUser(null); };
  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}
function useAuth() { return useContext(AuthContext); }

// ---------- Modal (universal) ----------
function Modal({ open, title, initial, fields, onClose, onSave }) {
  const [form, setForm] = useState(initial || {});

  useEffect(() => setForm(initial || {}), [initial, open]);

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/40" onClick={onClose} />
        <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ duration: 0.18 }} className="relative z-50 w-full max-w-2xl bg-white rounded shadow-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">{title}</h3>
            <button onClick={onClose} className="text-gray-500">✕</button>
          </div>
          <div className="space-y-3">
            {fields.map(f => (
              <div key={f.key}>
                <label className="block text-sm text-gray-700 mb-1">{f.label}</label>
                {f.type === 'textarea' ? (
                  <textarea value={form[f.key] || ''} onChange={e => setForm({ ...form, [f.key]: e.target.value })} className="w-full border rounded p-2" />
                ) : (
                  <input type={f.type || 'text'} value={form[f.key] || ''} onChange={e => setForm({ ...form, [f.key]: e.target.value })} className="w-full border rounded p-2" />
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={onClose} className="px-4 py-2 rounded border">Отмена</button>
            <button onClick={() => onSave(form)} className="px-4 py-2 rounded bg-blue-600 text-white">Сохранить</button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ---------- Helpers ----------
function uid() { return Date.now() + Math.random().toString(16).slice(2); }
function formatDateInput(d) {
  if (!d) return '';
  const dt = (typeof d === 'string') ? new Date(d) : d;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function daysBetween(a, b) {
  const A = new Date(a);
  const B = new Date(b);
  const diff = Math.ceil((B - A) / (24*3600*1000));
  return diff > 0 ? diff : 0;
}

// ---------- CSV export ----------
function exportAllCSV(allData) {
  // create sections
  const lines = [];
  const addSection = (name, arr) => {
    lines.push(`--- ${name} ---`);
    if (!arr.length) { lines.push(''); return; }
    const keys = Object.keys(arr[0]);
    lines.push(keys.join(','));
    arr.forEach(r => {
      lines.push(keys.map(k => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','));
    });
    lines.push('');
  };
  addSection('Rentals', allData.rentals);
  addSection('Clients', allData.clients);
  addSection('Equipment', allData.equipment);
  addSection('Expenses', allData.expenses);
  addSection('Repairs', allData.repairs);
  addSection('Writeoffs', allData.writeoffs);
  addSection('Arrivals', allData.arrivals);

  const blob = new Blob([lines.join('
')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'prokat_data.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- Main App ----------
export default function App() {
  // seed default data
  useEffect(() => ensureSeed(), []);

  // load all data states
  const [rentals, setRentals] = useState(() => load(STORAGE_KEYS.rentals));
  const [clients, setClients] = useState(() => load(STORAGE_KEYS.clients));
  const [equipment, setEquipment] = useState(() => load(STORAGE_KEYS.equipment));
  const [expenses, setExpenses] = useState(() => load(STORAGE_KEYS.expenses));
  const [repairs, setRepairs] = useState(() => load(STORAGE_KEYS.repairs));
  const [writeoffs, setWriteoffs] = useState(() => load(STORAGE_KEYS.writeoffs));
  const [arrivals, setArrivals] = useState(() => load(STORAGE_KEYS.arrivals));

  // persist on change
  useEffect(() => save(STORAGE_KEYS.rentals, rentals), [rentals]);
  useEffect(() => save(STORAGE_KEYS.clients, clients), [clients]);
  useEffect(() => save(STORAGE_KEYS.equipment, equipment), [equipment]);
  useEffect(() => save(STORAGE_KEYS.expenses, expenses), [expenses]);
  useEffect(() => save(STORAGE_KEYS.repairs, repairs), [repairs]);
  useEffect(() => save(STORAGE_KEYS.writeoffs, writeoffs), [writeoffs]);
  useEffect(() => save(STORAGE_KEYS.arrivals, arrivals), [arrivals]);

  // Auto-update rental statuses based on date
  useEffect(() => {
    const today = new Date();
    let changed = false;
    const updated = rentals.map(r => {
      if (!r.endDate) return r;
      const end = new Date(r.endDate + 'T23:59:59');
      if (end < today && r.status === 'in_rent') {
        changed = true;
        return { ...r, status: 'returned' };
      }
      return r;
    });
    if (changed) setRentals(updated);
  }, []); // run once on mount

  // Search/filter states
  const [query, setQuery] = useState('');
  const [activeSection, setActiveSection] = useState('rentals');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitial, setModalInitial] = useState(null);
  const [modalFields, setModalFields] = useState([]);
  const [modalTitle, setModalTitle] = useState('');
  const [modalSaveHandler, setModalSaveHandler] = useState(() => () => {});

  const openEditModal = (section, item) => {
    setModalOpen(true);
    setModalInitial(item);
    setModalTitle(`Редактировать — ${section}`);
    // create fields dynamically based on section
    const fieldsBy = {
      rentals: [
        { key: 'clientId', label: 'Client ID' },
        { key: 'equipmentId', label: 'Equipment ID' },
        { key: 'qty', label: 'Количество', type: 'number' },
        { key: 'pricePerDay', label: 'Цена/день', type: 'number' },
        { key: 'startDate', label: 'Дата выдачи', type: 'date' },
        { key: 'endDate', label: 'Дата возврата', type: 'date' },
        { key: 'status', label: 'Статус' }
      ],
      clients: [
        { key: 'name', label: 'Имя' }, { key: 'phone', label: 'Телефон' }, { key: 'email', label: 'Email' }
      ],
      equipment: [
        { key: 'name', label: 'Название' }, { key: 'qty', label: 'Количество', type: 'number' }, { key: 'price', label: 'Цена', type: 'number' }
      ],
      expenses: [ { key: 'category', label: 'Категория' }, { key: 'desc', label: 'Описание' }, { key: 'amount', label: 'Сумма', type: 'number' }, { key: 'date', label: 'Дата', type: 'date' } ],
      repairs: [ { key: 'equipmentId', label: 'Equipment ID' }, { key: 'start', label: 'Дата начала', type: 'date' }, { key: 'end', label: 'Дата окончания', type: 'date' }, { key: 'cost', label: 'Стоимость', type: 'number' } ],
      writeoffs: [ { key: 'equipmentId', label: 'Equipment ID' }, { key: 'date', label: 'Дата', type: 'date' }, { key: 'reason', label: 'Причина' } ],
      arrivals: [ { key: 'name', label: 'Название' }, { key: 'qty', label: 'Количество', type: 'number' }, { key: 'price', label: 'Цена', type: 'number' }, { key: 'date', label: 'Дата', type: 'date' } ]
    };

    setModalFields(fieldsBy[section] || []);

    // handler
    setModalSaveHandler(() => (updated) => {
      // merge and save into correct collection
      if (section === 'rentals') {
        setRentals(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'clients') {
        setClients(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'equipment') {
        setEquipment(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'expenses') {
        setExpenses(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'repairs') {
        setRepairs(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'writeoffs') {
        setWriteoffs(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      } else if (section === 'arrivals') {
        setArrivals(prev => prev.map(x => x.id === updated.id ? { ...x, ...updated } : x));
      }
      setModalOpen(false);
    });
  };

  const closeModal = () => { setModalOpen(false); };

  // Add row helpers (simple inline add above table)
  function addTo(section, obj) {
    const withId = { ...obj, id: uid() };
    if (section === 'rentals') setRentals(prev => [...prev, withId]);
    if (section === 'clients') setClients(prev => [...prev, withId]);
    if (section === 'equipment') setEquipment(prev => [...prev, withId]);
    if (section === 'expenses') setExpenses(prev => [...prev, withId]);
    if (section === 'repairs') setRepairs(prev => [...prev, withId]);
    if (section === 'writeoffs') setWriteoffs(prev => [...prev, withId]);
    if (section === 'arrivals') setArrivals(prev => [...prev, withId]);
  }

  function deleteFrom(section, id) {
    if (!confirm('Удалить запись?')) return;
    if (section === 'rentals') setRentals(prev => prev.filter(x => x.id !== id));
    if (section === 'clients') setClients(prev => prev.filter(x => x.id !== id));
    if (section === 'equipment') setEquipment(prev => prev.filter(x => x.id !== id));
    if (section === 'expenses') setExpenses(prev => prev.filter(x => x.id !== id));
    if (section === 'repairs') setRepairs(prev => prev.filter(x => x.id !== id));
    if (section === 'writeoffs') setWriteoffs(prev => prev.filter(x => x.id !== id));
    if (section === 'arrivals') setArrivals(prev => prev.filter(x => x.id !== id));
  }

  // compute profit = income - expenses
  const income = rentals.reduce((sum, r) => {
    const days = daysBetween(r.startDate, r.endDate) || 1;
    const itemIncome = (Number(r.pricePerDay || 0) * days * (Number(r.qty || 1)));
    return sum + itemIncome;
  }, 0);
  const expenseSum = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const profit = income - expenseSum;

  // CSV export handler
  const handleExport = () => exportAllCSV({ rentals, clients, equipment, expenses, repairs, writeoffs, arrivals });

  // small search helper
  const match = (obj) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return Object.values(obj).some(v => String(v || '').toLowerCase().includes(q));
  };

  // Reports: group monthly sums for rentals income and expenses
  function monthlySeries() {
    const map = {};
    const add = (key, val) => { map[key] = (map[key] || 0) + val; };
    rentals.forEach(r => {
      const m = (r.startDate || '').slice(0,7) || 'unknown';
      const days = daysBetween(r.startDate, r.endDate) || 1;
      add(m, Number(r.pricePerDay || 0) * days * Number(r.qty || 1));
    });
    expenses.forEach(e => {
      const m = (e.date || '').slice(0,7) || 'unknown';
      add(m + '_exp', Number(e.amount || 0));
    });
    const months = Array.from(new Set(Object.keys(map).map(k => k.includes('_') ? k.split('_')[0] : k))).sort();
    return months.map(m => ({ month: m, income: map[m] || 0, expenses: map[m + '_exp'] || 0, profit: (map[m] || 0) - (map[m + '_exp'] || 0) }));
  }

  // Calendar events derived from rentals
  const eventsByDate = {};
  rentals.forEach(r => {
    if (r.startDate) {
      eventsByDate[r.startDate] = eventsByDate[r.startDate] || [];
      eventsByDate[r.startDate].push({ type: 'start', rental: r });
    }
    if (r.endDate) {
      eventsByDate[r.endDate] = eventsByDate[r.endDate] || [];
      eventsByDate[r.endDate].push({ type: 'end', rental: r });
    }
  });

  // UI rendering
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="min-h-screen bg-gray-100">
          {/* Topbar */}
          <div className="bg-white border-b px-4 py-3 flex items-center justify-between">
            <div className="font-bold text-xl">Прокат CRM</div>
            <div className="flex items-center gap-4 text-sm text-gray-600">
              <div>{new Date().toLocaleString()}</div>
              <div>Чистая прибыль: <strong>{profit} ₽</strong></div>
              <button onClick={handleExport} className="px-3 py-1 bg-indigo-600 text-white rounded">Экспорт данных</button>
            </div>
          </div>

          <div className="flex">
            {/* Sidebar */}
            <aside className="w-64 bg-white border-r p-4">
              <nav className="space-y-2 text-sm">
                <button onClick={() => setActiveSection('rentals')} className={`w-full text-left p-2 rounded ${activeSection==='rentals'?'bg-indigo-50':''}`}>Прокат</button>
                <button onClick={() => setActiveSection('clients')} className={`w-full text-left p-2 rounded ${activeSection==='clients'?'bg-indigo-50':''}`}>Клиенты</button>
                <button onClick={() => setActiveSection('equipment')} className={`w-full text-left p-2 rounded ${activeSection==='equipment'?'bg-indigo-50':''}`}>Оборудование</button>
                <button onClick={() => setActiveSection('expenses')} className={`w-full text-left p-2 rounded ${activeSection==='expenses'?'bg-indigo-50':''}`}>Расходы</button>
                <button onClick={() => setActiveSection('repairs')} className={`w-full text-left p-2 rounded ${activeSection==='repairs'?'bg-indigo-50':''}`}>Ремонт</button>
                <button onClick={() => setActiveSection('writeoffs')} className={`w-full text-left p-2 rounded ${activeSection==='writeoffs'?'bg-indigo-50':''}`}>Списание</button>
                <button onClick={() => setActiveSection('arrivals')} className={`w-full text-left p-2 rounded ${activeSection==='arrivals'?'bg-indigo-50':''}`}>Приход</button>
                <button onClick={() => setActiveSection('calendar')} className={`w-full text-left p-2 rounded ${activeSection==='calendar'?'bg-indigo-50':''}`}>Календарь</button>
                <button onClick={() => setActiveSection('reports')} className={`w-full text-left p-2 rounded ${activeSection==='reports'?'bg-indigo-50':''}`}>Отчёты</button>
              </nav>
            </aside>

            {/* Content area */}
            <main className="flex-1 p-6">
              <div className="mb-4 flex items-center justify-between">
                <input placeholder="Поиск..." value={query} onChange={e => setQuery(e.target.value)} className="border px-3 py-2 rounded w-1/3" />
                <div className="text-sm text-gray-500">Раздел: <strong>{activeSection}</strong></div>
              </div>

              {/* Sections rendering */}
              {activeSection === 'rentals' && (
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-lg font-semibold">Прокат</h2>
                    <div className="text-sm text-gray-500">Доход: <strong>{income} ₽</strong></div>
                  </div>
                  <AddRental clients={clients} equipment={equipment} onAdd={(obj) => addTo('rentals', obj)} />
                  <Table
                    items={rentals.filter(match)}
                    columns={['id','clientId','equipmentId','qty','pricePerDay','startDate','endDate','status']}
                    onEdit={(it) => openEditModal('rentals', it)}
                    onDelete={(id) => deleteFrom('rentals', id)}
                    clients={clients}
                    equipment={equipment}
                  />
                </section>
              )}

              {activeSection === 'clients' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Клиенты</h2>
                  <AddInline columns={[ 'name','phone','email' ]} onAdd={(o) => addTo('clients', o)} />
                  <Table items={clients.filter(match)} columns={['id','name','phone','email']} onEdit={(it)=>openEditModal('clients', it)} onDelete={(id)=>deleteFrom('clients', id)} />
                </section>
              )}

              {activeSection === 'equipment' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Оборудование</h2>
                  <AddInline columns={[ 'name','qty','price' ]} onAdd={(o)=>addTo('equipment', o)} />
                  <Table items={equipment.filter(match)} columns={['id','name','qty','price']} onEdit={(it)=>openEditModal('equipment', it)} onDelete={(id)=>deleteFrom('equipment', id)} />
                </section>
              )}

              {activeSection === 'expenses' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Расходы</h2>
                  <AddInline columns={[ 'category','desc','amount','date' ]} onAdd={(o)=>addTo('expenses', o)} />
                  <Table items={expenses.filter(match)} columns={['id','category','desc','amount','date']} onEdit={(it)=>openEditModal('expenses', it)} onDelete={(id)=>deleteFrom('expenses', id)} />
                </section>
              )}

              {activeSection === 'repairs' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Ремонт</h2>
                  <AddInline columns={[ 'equipmentId','start','end','cost' ]} onAdd={(o)=>addTo('repairs', o)} />
                  <Table items={repairs.filter(match)} columns={['id','equipmentId','start','end','cost']} onEdit={(it)=>openEditModal('repairs', it)} onDelete={(id)=>deleteFrom('repairs', id)} />
                </section>
              )}

              {activeSection === 'writeoffs' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Списание</h2>
                  <AddInline columns={[ 'equipmentId','date','reason' ]} onAdd={(o)=>addTo('writeoffs', o)} />
                  <Table items={writeoffs.filter(match)} columns={['id','equipmentId','date','reason']} onEdit={(it)=>openEditModal('writeoffs', it)} onDelete={(id)=>deleteFrom('writeoffs', id)} />
                </section>
              )}

              {activeSection === 'arrivals' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Приход</h2>
                  <AddInline columns={[ 'name','qty','price','date' ]} onAdd={(o)=>addTo('arrivals', o)} />
                  <Table items={arrivals.filter(match)} columns={['id','name','qty','price','date']} onEdit={(it)=>openEditModal('arrivals', it)} onDelete={(id)=>deleteFrom('arrivals', id)} />
                </section>
              )}

              {activeSection === 'calendar' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Календарь (выдачи / возвраты)</h2>
                  <div className="grid grid-cols-2 gap-4">
                    {Object.keys(eventsByDate).sort().map(d => (
                      <div key={d} className="bg-white p-3 rounded shadow-sm">
                        <div className="font-medium">{d}</div>
                        <ul className="mt-2">
                          {eventsByDate[d].map((ev, i) => (
                            <li key={i} className="text-sm py-1">
                              <button onClick={() => openEditModal('rentals', ev.rental)} className="text-indigo-600 underline">{ev.type === 'start' ? 'Выдача' : 'Возврат'}</button>
                              {' '}— {clients.find(c => c.id === Number(ev.rental.clientId))?.name || ev.rental.clientId} / {equipment.find(eq => eq.id === Number(ev.rental.equipmentId))?.name || ev.rental.equipmentId}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {activeSection === 'reports' && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Отчёты</h2>
                  <div className="bg-white p-4 rounded shadow-sm mb-4">
                    <div className="text-sm mb-2">Итоги: доходы <strong>{income} ₽</strong>, расходы <strong>{expenseSum} ₽</strong>, прибыль <strong>{profit} ₽</strong></div>
                    <div style={{ height: 300 }}>
                      <ResponsiveContainer>
                        <BarChart data={monthlySeries()}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="month" />
                          <YAxis />
                          <Tooltip />
                          <Bar dataKey="income" fill="#60a5fa" />
                          <Bar dataKey="expenses" fill="#fca5a5" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="bg-white p-4 rounded shadow-sm">
                    <h3 className="font-semibold mb-2">Таблица по месяцам</h3>
                    <table className="w-full text-sm border-collapse">
                      <thead><tr className="bg-gray-50"><th className="p-2">Месяц</th><th className="p-2">Доход</th><th className="p-2">Расходы</th><th className="p-2">Прибыль</th></tr></thead>
                      <tbody>{monthlySeries().map(m => (<tr key={m.month}><td className="p-2">{m.month}</td><td className="p-2">{m.income}</td><td className="p-2">{m.expenses}</td><td className="p-2">{m.profit}</td></tr>))}</tbody>
                    </table>
                  </div>
                </section>
              )}

            </main>
          </div>

          {/* Universal modal for editing */}
          <Modal open={modalOpen} title={modalTitle} initial={modalInitial} fields={modalFields} onClose={closeModal} onSave={modalSaveHandler} />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}

// ---------- Small helper components: AddInline, AddRental, Table ----------
function AddInline({ columns, onAdd }) {
  const [form, setForm] = useState({});
  return (
    <div className="bg-white p-3 rounded shadow-sm mb-3">
      <div className="flex gap-2 flex-wrap">
        {columns.map(c => (
          <input key={c} placeholder={c} value={form[c] || ''} onChange={e => setForm({ ...form, [c]: e.target.value })} className="border px-2 py-1 rounded" />
        ))}
        <button onClick={() => { onAdd(form); setForm({}); }} className="px-3 py-1 bg-green-600 text-white rounded">Добавить</button>
      </div>
    </div>
  );
}

function AddRental({ clients, equipment, onAdd }) {
  const [form, setForm] = useState({ clientId: '', equipmentId: '', qty: 1, pricePerDay: '', startDate: '', endDate: '' });
  return (
    <div className="bg-white p-3 rounded shadow-sm mb-3">
      <div className="flex gap-2 items-center">
        <select value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })} className="border p-2 rounded">
          <option value="">Клиент</option>
          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={form.equipmentId} onChange={e => setForm({ ...form, equipmentId: e.target.value })} className="border p-2 rounded">
          <option value="">Инструмент</option>
          {equipment.map(eq => <option key={eq.id} value={eq.id}>{eq.name}</option>)}
        </select>
        <input type="number" value={form.qty} min={1} onChange={e => setForm({ ...form, qty: e.target.value })} className="border p-2 rounded w-20" />
        <input placeholder="Цена/день" value={form.pricePerDay} onChange={e => setForm({ ...form, pricePerDay: e.target.value })} className="border p-2 rounded w-28" />
        <input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} className="border p-2 rounded" />
        <input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} className="border p-2 rounded" />
        <button onClick={() => { onAdd({ ...form, status: 'in_rent', id: uid() }); setForm({ clientId: '', equipmentId: '', qty: 1, pricePerDay: '', startDate: '', endDate: '' }); }} className="px-3 py-1 bg-green-600 text-white rounded">Добавить прокат</button>
      </div>
    </div>
  );
}

function Table({ items, columns, onEdit, onDelete, clients = [], equipment = [] }) {
  return (
    <div className="bg-white p-3 rounded shadow-sm">
      <table className="w-full text-sm border-collapse">
        <thead><tr className="bg-gray-50"><th className="p-2">#</th>{columns.map(c => <th key={c} className="p-2">{c}</th>)}<th className="p-2">Действия</th></tr></thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={it.id} className="border-t">
              <td className="p-2">{idx+1}</td>
              {columns.map(col => (
                <td key={col} className="p-2">
                  {col === 'clientId' ? (clients.find(c => c.id === Number(it[col]))?.name || it[col]) :
                   col === 'equipmentId' ? (equipment.find(e => e.id === Number(it[col]))?.name || it[col]) :
                   it[col]}
                </td>
              ))}
              <td className="p-2">
                <button onClick={() => onEdit(it)} className="text-indigo-600 mr-3">Редактировать</button>
                <button onClick={() => onDelete(it.id)} className="text-red-600">Удалить</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
