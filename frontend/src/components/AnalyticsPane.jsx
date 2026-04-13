import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Activity, PieChart as PieIcon, TrendingUp } from 'lucide-react';

const CAT_COLORS = {
  sales: '#8b5cf6', support: '#3b82f6', inquiry: '#f59e0b', urgent: '#ef4444', other: '#6b7280'
};

const PANEL_STYLE = {
  background: '#1e293b', border: '1px solid #1f2937', borderRadius: '1rem',
  padding: '1.25rem 1.5rem', boxShadow: '0 4px 24px rgba(0,0,0,0.3)'
};

function StatCard({ icon, label, value, accentColor }) {
  return (
    <div style={{ ...PANEL_STYLE, display: 'flex', alignItems: 'center', gap: '1rem' }}>
      <div style={{ padding: '0.75rem', background: `${accentColor}18`, borderRadius: '0.75rem', display: 'flex', color: accentColor }}>
        {icon}
      </div>
      <div>
        <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>{label}</p>
        <p style={{ margin: 0, fontSize: '1.875rem', fontWeight: 700, color: '#f8fafc', lineHeight: 1.1 }}>{value}</p>
      </div>
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '0.5rem', padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: '#f8fafc' }}>
      <p style={{ margin: 0, fontWeight: 600 }}>{label || payload[0]?.name}</p>
      <p style={{ margin: 0, color: '#94a3b8' }}>Count: <strong style={{ color: '#f8fafc' }}>{payload[0]?.value}</strong></p>
    </div>
  );
};

export default function AnalyticsPane({ analyticsData }) {
  const chartData = useMemo(() => {
    if (!analyticsData?.categories) return [];
    return Object.entries(analyticsData.categories)
      .map(([name, value]) => ({ name: name.charAt(0).toUpperCase() + name.slice(1), value, key: name }))
      .filter(d => d.value > 0);
  }, [analyticsData]);

  if (!analyticsData || chartData.length === 0) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#475569', gap: '1rem' }}>
        <Activity size={64} color="#334155" />
        <p style={{ margin: 0, fontSize: '1.125rem', color: '#64748b' }}>No analytics data yet</p>
        <p style={{ margin: 0, fontSize: '0.875rem', color: '#475569' }}>Data will populate as messages arrive</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', height: '100%' }}>
      {/* Stats Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        <StatCard icon={<Activity size={22} />} label="Total Messages" value={analyticsData.totalMessages} accentColor="#4ade80" />
        <StatCard icon={<TrendingUp size={22} />} label="Categories" value={chartData.length} accentColor="#818cf8" />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', flex: 1 }}>
        {/* Bar Chart */}
        <div style={{ ...PANEL_STYLE, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
            <Activity size={16} color="#4ade80" />
            <span style={{ fontWeight: 600, fontSize: '0.9375rem', color: '#f8fafc' }}>Volume by Category</span>
          </div>
          <div style={{ flex: 1, minHeight: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barCategoryGap="30%">
                <XAxis dataKey="name" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#475569" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.key} fill={CAT_COLORS[entry.key] || CAT_COLORS.other} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pie Chart */}
        <div style={{ ...PANEL_STYLE, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem' }}>
            <PieIcon size={16} color="#4ade80" />
            <span style={{ fontWeight: 600, fontSize: '0.9375rem', color: '#f8fafc' }}>Distribution</span>
          </div>
          <div style={{ flex: 1, minHeight: 200, display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <ResponsiveContainer width="60%" height="100%">
              <PieChart>
                <Pie data={chartData} cx="50%" cy="50%" innerRadius="45%" outerRadius="70%" paddingAngle={4} dataKey="value" stroke="none">
                  {chartData.map((entry) => (
                    <Cell key={entry.key} fill={CAT_COLORS[entry.key] || CAT_COLORS.other} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            {/* Legend */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {chartData.map(d => (
                <div key={d.key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: CAT_COLORS[d.key] || CAT_COLORS.other, flexShrink: 0 }} />
                  <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{d.name}</span>
                  <span style={{ fontSize: '0.75rem', color: '#f8fafc', fontWeight: 600, marginLeft: 'auto' }}>{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
