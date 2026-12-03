import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { BookOpen, FileText, LayoutDashboard, LogOut, MessageCircle, Package, Sprout } from 'lucide-react';

const destinations = [
  { to: '/admin', label: 'مقالات و پیشخوان', icon: LayoutDashboard, end: true },
  { to: '/admin/modules', label: 'محتوای تخصصی', icon: BookOpen },
  { to: '/admin/site', label: 'اجزای سایت', icon: FileText },
  { to: '/admin/consultations', label: 'پرسش‌ها', icon: MessageCircle },
  { to: '/admin/store', label: 'فروشگاه و سفارش‌ها', icon: Package },
];

export default function AdminNavigation({ onLogout, identity }) {
  const { pathname } = useLocation();
  return <header className="admin-header admin-global-header">
    <Link className="admin-global-brand" to="/admin"><span><Sprout size={21}/></span><b>مدیریت مهرانا<small>همه بخش‌ها در یک‌جا</small></b></Link>
    <nav className="admin-global-nav" aria-label="بخش‌های مدیریت">
      {destinations.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `admin-global-link${isActive ? ' active' : ''}`} aria-current={pathname === to ? 'page' : undefined}><Icon size={16}/><span>{label}</span></NavLink>)}
    </nav>
    <div className="admin-global-account">{identity&&<span className="admin-global-identity">{identity}</span>}<button className="btn ghost" onClick={onLogout}><LogOut size={15}/> خروج امن</button></div>
  </header>;
}
