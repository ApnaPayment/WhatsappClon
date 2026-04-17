import React, { useState, useEffect } from 'react';
import { Briefcase, Plus, X, DollarSign, TrendingUp, Target, Trophy } from 'lucide-react';

const API = '';

const STAGES = [
  { key: 'lead', label: 'Lead', color: '#8b5cf6' },
  { key: 'qualified', label: 'Qualified', color: '#3b82f6' },
  { key: 'proposal', label: 'Proposal', color: '#f59e0b' },
  { key: 'negotiation', label: 'Negotiation', color: '#f97316' },
  { key: 'won', label: 'Won', color: '#22c55e' },
  { key: 'lost', label: 'Lost', color: '#6b7280' },
];

function DealCard({ deal, onStageChange, onDelete }) {
  const stage = STAGES.find(s => s.key === deal.stage) || STAGES[0];

  return (
    <div style={{ background: '#202c33', borderRadius: '0.625rem', padding: '0.875rem', marginBottom: '0.5rem', border: '1px solid #2a3942', transition: 'border-color 0.15s' }}
      onMouseEnter={e => e.currentTarget.style.borderColor = '#374151'}
      onMouseLeave={e => e.currentTarget.style.borderColor = '#2a3942'}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
        <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#e9edef', flex: 1, marginRight: '0.5rem', wordBreak: 'break-word' }}>{deal.title}</span>
        <button onClick={() => onDelete(deal.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a030', padding: 0, display: 'flex', alignItems: 'center', flexShrink: 0 }}
          onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
          onMouseLeave={e => e.currentTarget.style.color = '#8696a030'}>
          <X size={14} />
        </button>
      </div>
      {deal.value > 0 && (
        <div style={{ fontSize: '1rem', fontWeight: 700, color: '#22c55e', marginBottom: '0.5rem' }}>
          ₹{deal.value.toLocaleString()}
        </div>
      )}
      {deal.chat_id && (
        <div style={{ fontSize: '0.7rem', color: '#8696a0', marginBottom: '0.5rem', background: '#2a3942', borderRadius: '0.25rem', padding: '0.125rem 0.5rem', display: 'inline-block' }}>
          {deal.chat_id.split('@')[0]}
        </div>
      )}
      {deal.notes && (
        <div style={{ fontSize: '0.75rem', color: '#8696a060', marginBottom: '0.5rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{deal.notes}</div>
      )}
      <select value={deal.stage} onChange={e => onStageChange(deal.id, e.target.value)}
        style={{ background: `${stage.color}15`, border: `1px solid ${stage.color}40`, borderRadius: '0.375rem', color: stage.color, fontSize: '0.7rem', padding: '0.2rem 0.5rem', outline: 'none', cursor: 'pointer', fontWeight: 600, width: '100%' }}>
        {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
    </div>
  );
}

function AddDealModal({ onSave, onClose }) {
  const [form, setForm] = useState({ title: '', value: '', stage: 'lead', notes: '', chat_id: '' });

  const save = () => {
    if (!form.title.trim()) return;
    onSave({ ...form, value: parseFloat(form.value) || 0 });
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#202c33', borderRadius: '0.75rem', width: 420, padding: '1.5rem', boxShadow: '0 20px 60px rgba(0,0,0,0.5)', border: '1px solid #2a3942', display: 'flex', flexDirection: 'column', gap: '0.75rem' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, color: '#e9edef', fontSize: '1rem' }}>New Deal</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8696a0', display: 'flex', alignItems: 'center' }}><X size={18} /></button>
        </div>
        <input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Deal title *" autoFocus
          style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none' }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Value (₹)</label>
            <input type="number" value={form.value} onChange={e => setForm(p => ({ ...p, value: e.target.value }))} placeholder="0"
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>Stage</label>
            <select value={form.stage} onChange={e => setForm(p => ({ ...p, stage: e.target.value }))}
              style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#8696a0', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', boxSizing: 'border-box' }}>
              {STAGES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label style={{ fontSize: '0.7rem', color: '#8696a0', display: 'block', marginBottom: '0.25rem' }}>WhatsApp Contact ID (optional)</label>
          <input value={form.chat_id} onChange={e => setForm(p => ({ ...p, chat_id: e.target.value }))} placeholder="e.g. 9198765@c.us"
            style={{ width: '100%', background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', boxSizing: 'border-box' }} />
        </div>
        <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Notes…" rows={2}
          style={{ background: '#2a3942', border: '1px solid #374151', borderRadius: '0.5rem', color: '#e9edef', fontSize: '0.875rem', padding: '0.5rem 0.75rem', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={save} style={{ flex: 1, background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.625rem', cursor: 'pointer', fontWeight: 600, fontSize: '0.875rem' }}>Create Deal</button>
          <button onClick={onClose} style={{ background: '#374151', border: 'none', borderRadius: '0.5rem', color: '#8696a0', padding: '0.625rem 1rem', cursor: 'pointer', fontSize: '0.875rem' }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export default function PipelinePane() {
  const [deals, setDeals] = useState([]);
  const [showModal, setShowModal] = useState(false);

  const load = () => fetch(`${API}/api/deals`).then(r => r.json()).then(setDeals).catch(() => {});
  useEffect(() => { load(); }, []);

  const save = async (form) => {
    await fetch(`${API}/api/deals`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    setShowModal(false);
    load();
  };

  const changeStage = async (id, stage) => {
    await fetch(`${API}/api/deals/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage }) });
    load();
  };

  const remove = async (id) => {
    await fetch(`${API}/api/deals/${id}`, { method: 'DELETE' });
    load();
  };

  // Pipeline stats
  const totalValue = deals.reduce((s, d) => s + (d.value || 0), 0);
  const wonValue = deals.filter(d => d.stage === 'won').reduce((s, d) => s + (d.value || 0), 0);
  const wonCount = deals.filter(d => d.stage === 'won').length;
  const winRate = deals.length > 0 ? Math.round((wonCount / deals.length) * 100) : 0;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0b141a' }}>
      {/* Header */}
      <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #2a3942', background: '#202c33', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Briefcase size={20} color="#00a884" />
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#e9edef' }}>Sales Pipeline</h2>
        </div>
        <button onClick={() => setShowModal(true)}
          style={{ background: '#00a884', border: 'none', borderRadius: '0.5rem', color: '#111b21', padding: '0.5rem 1rem', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
          <Plus size={16} /> New Deal
        </button>
      </div>

      {/* Stats bar */}
      {deals.length > 0 && (
        <div style={{ display: 'flex', gap: '2rem', padding: '0.75rem 1.5rem', background: '#202c33', borderBottom: '1px solid #2a3942' }}>
          {[
            { label: 'Total Deals', value: deals.length, icon: <Briefcase size={14} />, color: '#8696a0' },
            { label: 'Pipeline Value', value: `₹${totalValue.toLocaleString()}`, icon: <DollarSign size={14} />, color: '#3b82f6' },
            { label: 'Won Value', value: `₹${wonValue.toLocaleString()}`, icon: <Trophy size={14} />, color: '#22c55e' },
            { label: 'Win Rate', value: `${winRate}%`, icon: <Target size={14} />, color: winRate >= 50 ? '#22c55e' : '#f59e0b' },
          ].map(stat => (
            <div key={stat.label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ color: stat.color }}>{stat.icon}</div>
              <div>
                <div style={{ fontSize: '0.65rem', color: '#8696a0' }}>{stat.label}</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: stat.color }}>{stat.value}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Kanban Board */}
      <div style={{ flex: 1, overflowX: 'auto', overflowY: 'hidden', padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', gap: '0.875rem', height: '100%', minWidth: 900 }}>
          {STAGES.map(stage => {
            const stageDeals = deals.filter(d => d.stage === stage.key);
            const stageValue = stageDeals.reduce((s, d) => s + (d.value || 0), 0);
            return (
              <div key={stage.key} style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column' }}>
                <div style={{ marginBottom: '0.75rem', padding: '0.625rem 0.75rem', background: `${stage.color}10`, borderRadius: '0.5rem', border: `1px solid ${stage.color}25` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: stage.color }} />
                      <span style={{ fontWeight: 600, fontSize: '0.8rem', color: stage.color }}>{stage.label}</span>
                    </div>
                    <span style={{ background: `${stage.color}20`, color: stage.color, borderRadius: '9999px', padding: '0 0.5rem', fontSize: '0.7rem', fontWeight: 700 }}>{stageDeals.length}</span>
                  </div>
                  {stageValue > 0 && <div style={{ fontSize: '0.7rem', color: stage.color, opacity: 0.75 }}>₹{stageValue.toLocaleString()}</div>}
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {stageDeals.map(deal => (
                    <DealCard key={deal.id} deal={deal} onStageChange={changeStage} onDelete={remove} />
                  ))}
                  {stageDeals.length === 0 && (
                    <div style={{ textAlign: 'center', color: '#8696a030', fontSize: '0.75rem', paddingTop: '1.5rem' }}>Empty</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {showModal && <AddDealModal onSave={save} onClose={() => setShowModal(false)} />}
    </div>
  );
}
