import React, { useState, useEffect } from 'react';
import { CheckSquare, Plus, X, Calendar, Flag, User, Clock, CheckCircle2, Circle, AlarmClock, Trash2, Pencil, Filter } from 'lucide-react';

const API = '';

const STATUS_COLS = [
  { key: 'todo', label: 'To Do', color: '#8696a0', bg: '#8696a010' },
  { key: 'in_progress', label: 'In Progress', color: '#3b82f6', bg: '#3b82f610' },
  { key: 'done', label: 'Done', color: '#22c55e', bg: '#22c55e10' },
];

const PRIORITY_COLORS = { high: '#ef4444', med: '#f97316', low: '#22c55e' };

function TaskCard({ task, onStatusChange, onDelete, onEdit }) {
  const isOverdue = task.due_date && task.due_date * 1000 < Date.now() && task.status !== 'done';

  return (
    <div style={{ background: '#202c33', borderRadius: '0.625rem', padding: '0.75rem', marginBottom: '0.5rem', border: `1px solid ${isOverdue ? '#ef444440' : '#2a3942'}`, cursor: 'pointer', transition: 'border-color 0.15s' }}
      onMouseEnter={e => e.currentTarget.style.borderColor = '#374151'}
      onMouseLeave={e => e.currentTarget.style.borderColor = isOverdue ? '#ef444440' : '#2a3942'}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
        <button onClick={() => onStatusChange(task)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: task.status === 'done' ? '#22c55e' : '#8696a0', padding: 0, marginTop: '1px', flexShrink: 0 }}>
          {task.status === 'done' ? <CheckCircle2 size={17} /> : task.status === 'in_progress' ? <Clock size={17} color="#3b82f6" /> : <Circle size={17} />}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.875rem', color: task.status === 'done' ? '#8696a0' : '#e9edef', textDecoration: task.status === 'done' ? 'line-through' : 'none', marginBottom: '0.375rem', wordBreak: 'break-word' }}>
            {task.title}
          </div>
          {task.description && (
            <div style={{ fontSize: '0.75rem', color: '#8696a060', marginBottom: '0.375rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.description}</div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {task.due_date && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.7rem', color: isOverdue ? '#ef4444' : '#8696a0' }}>
                <Calendar size={10} />
                {new Date(task.due_date * 1000).toLocaleDateString()}
                {isOverdue && ' ⚠'}
              </span>
            )}
            {task.assigned_to && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.7rem', color: '#8696a0' }}>
                <User size={10} /> {task.assigned_to}
              </span>
            )}
            {task.chat_id && (
              <span style={{ fontSize: '0.65rem', color: '#8696a050', background: '#2a3942', borderRadius: '0.25rem', padding: '0 0.375rem' }}>
                {task.chat_id.split('@')[0]}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', flexShrink: 0, alignItems: 'flex-end' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: PRIORITY_COLORS[task.priority] || '#8696a0' }} title={`Priority: ${task.priority}`} />
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            <button onClick={(e) => { e.stopPropagation(); onEdit(task); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a050', padding: '2px', display: 'flex', alignItems: 'center' }}
              onMouseEnter={e => e.currentTarget.style.color = '#e9edef'}
              onMouseLeave={e => e.currentTarget.style.color = '#8696a050'}>
              <Pencil size={12} />
            </button>
            <button onClick={(e) => { e.stopPropagation(); onDelete(task.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a050', padding: '2px', display: 'flex', alignItems: 'center' }}
              onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
              onMouseLeave={e => e.currentTarget.style.color = '#8696a050'}>
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddTaskModal({ onSave, onClose, initial }) {
  const [form, setForm] = useState(initial || { title: '', description: '', due_date: '', priority: 'med', assigned_to: '', status: 'todo' });

  const save = () => {
    if (!form.title.trim()) return;
    onSave({ ...form, due_date: form.due_date ? Math.floor(new Date(form.due_date).getTime() / 1000) : null });
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#202c33', borderRadius: '0.75rem', width: 440, padding: '1.5rem', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', border: '1px solid #2a3942', display: 'flex', flexDirection: 'column', gap: '0.75rem' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, color: '#e9edef', fontSize: '1rem' }}>{initial ? 'Edit Task' : 'New Task'}</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}><X size={18} /></button>
        </div>
        <input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Task title *" autoFocus
          style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none' }} />
        <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Description (optional)" rows={2}
          style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Due Date</label>
            <input type="date" value={form.due_date} onChange={e => setForm(p => ({ ...p, due_date: e.target.value }))}
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.5rem', outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Priority</label>
            <select value={form.priority} onChange={e => setForm(p => ({ ...p, priority: e.target.value }))}
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.5rem', outline: 'none', boxSizing: 'border-box' }}>
              <option value="low">Low Priority</option>
              <option value="med">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Status</label>
            <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value }))}
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.5rem', outline: 'none', boxSizing: 'border-box' }}>
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Assigned To</label>
            <input value={form.assigned_to} onChange={e => setForm(p => ({ ...p, assigned_to: e.target.value }))} placeholder="Name or number"
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.5rem', outline: 'none', boxSizing: 'border-box' }} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
          <button onClick={save} style={{ flex: 1, background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.625rem', cursor: 'pointer', fontWeight: 600, fontSize: '0.875rem' }}>
            {initial ? 'Update Task' : 'Create Task'}
          </button>
          <button onClick={onClose} style={{ background: '#374151', border: 'none', borderRadius: '0.5rem', color: '#8696a0', padding: '0.625rem 1rem', cursor: 'pointer', fontSize: '0.875rem' }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export default function TasksPane() {
  const [tasks, setTasks] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');

  const load = () => {
    fetch(`${API}/api/tasks`).then(r => r.json()).then(setTasks).catch(() => {});
  };

  useEffect(() => { load(); }, []);

  const cycleStatus = async (task) => {
    const next = { todo: 'in_progress', in_progress: 'done', done: 'todo' }[task.status] || 'todo';
    await fetch(`${API}/api/tasks/${task.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }) });
    load();
  };

  const remove = async (id) => {
    await fetch(`${API}/api/tasks/${id}`, { method: 'DELETE' });
    load();
  };

  const save = async (data) => {
    if (editingTask) {
      await fetch(`${API}/api/tasks/${editingTask.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    } else {
      await fetch(`${API}/api/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    }
    load();
    setShowModal(false);
    setEditingTask(null);
  };

  const openEdit = (task) => {
    setEditingTask({ ...task, due_date: task.due_date ? new Date(task.due_date * 1000).toISOString().split('T')[0] : '' });
    setShowModal(true);
  };

  const filtered = tasks.filter(t => {
    if (filterStatus !== 'all' && t.status !== filterStatus) return false;
    if (filterPriority !== 'all' && t.priority !== filterPriority) return false;
    return true;
  });

  const overdue = filtered.filter(t => t.due_date && t.due_date * 1000 < Date.now() && t.status !== 'done').length;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0b141a' }}>
      {/* Header */}
      <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #2a3942', background: '#202c33', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <CheckSquare size={20} color="#00a884" />
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#e9edef' }}>Tasks</h2>
          <span style={{ background: '#2a3942', color: '#8696a0', borderRadius: '9999px', padding: '0.125rem 0.625rem', fontSize: '0.75rem' }}>{filtered.length}</span>
          {overdue > 0 && (
            <span style={{ background: '#ef444420', color: '#ef4444', borderRadius: '9999px', padding: '0.125rem 0.625rem', fontSize: '0.75rem', border: '1px solid #ef444440', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <AlarmClock size={11} /> {overdue} overdue
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
            style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.375rem 0.5rem', outline: 'none' }}>
            <option value="all">All Status</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="done">Done</option>
          </select>
          <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
            style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.8rem', padding: '0.375rem 0.5rem', outline: 'none' }}>
            <option value="all">All Priority</option>
            <option value="high">High</option>
            <option value="med">Medium</option>
            <option value="low">Low</option>
          </select>
          <button onClick={() => { setEditingTask(null); setShowModal(true); }}
            style={{ background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.5rem 1rem', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
            <Plus size={16} /> New Task
          </button>
        </div>
      </div>

      {/* Kanban Board */}
      <div style={{ flex: 1, overflowX: 'auto', overflowY: 'hidden', padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', gap: '1rem', height: '100%', minWidth: 700 }}>
          {STATUS_COLS.map(col => {
            const colTasks = filtered.filter(t => t.status === col.key);
            return (
              <div key={col.key} style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', padding: '0.625rem 0.75rem', background: col.bg, borderRadius: '0.5rem', border: `1px solid ${col.color}30` }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: col.color }} />
                  <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: col.color }}>{col.label}</span>
                  <span style={{ marginLeft: 'auto', background: `${col.color}20`, color: col.color, borderRadius: '9999px', padding: '0 0.5rem', fontSize: '0.7rem', fontWeight: 700 }}>{colTasks.length}</span>
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {colTasks.map(task => (
                    <TaskCard key={task.id} task={task} onStatusChange={cycleStatus} onDelete={remove} onEdit={openEdit} />
                  ))}
                  {colTasks.length === 0 && (
                    <div style={{ textAlign: 'center', color: '#8696a030', fontSize: '0.75rem', paddingTop: '1.5rem' }}>Empty</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {showModal && (
        <AddTaskModal
          initial={editingTask}
          onSave={save}
          onClose={() => { setShowModal(false); setEditingTask(null); }}
        />
      )}
    </div>
  );
}
