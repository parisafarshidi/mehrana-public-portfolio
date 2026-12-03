import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, PackageSearch, RefreshCw, ShoppingBag } from 'lucide-react';

const toman=value=>new Intl.NumberFormat('fa-IR').format(Math.round(Number(value||0)/10))+' تومان';
const statusInfo={
  awaiting_payment:{title:'در انتظار بررسی پرداخت',message:'اگر واریز کرده‌ای، مدیر پرداخت را بررسی می‌کند.',icon:PackageSearch},
  paid:{title:'پرداخت تأیید شد',message:'پرداختت تأیید شد؛ به‌زودی آماده‌سازی را شروع می‌کنیم.',icon:CheckCircle2},
  processing:{title:'در حال آماده‌سازی',message:'داریم سفارشت را با دقت آماده می‌کنیم.',icon:PackageSearch},
  shipped:{title:'ارسال‌شده',message:'سفارشت راه افتاده؛ امیدواریم به‌زودی به دستت برسد.',icon:PackageSearch},
  completed:{title:'تکمیل‌شده',message:'سفارش به مقصد رسیده؛ ممنون که مهرانا را انتخاب کردی.',icon:CheckCircle2},
  cancelled:{title:'لغوشده',message:'این سفارش لغو شده است؛ اگر پرسشی داری با پشتیبانی تماس بگیر.',icon:PackageSearch},
};

export default function MyOrders(){
  const [items,setItems]=useState([]),[state,setState]=useState('loading'),[notice,setNotice]=useState('');
  const load=useCallback(async()=>{setNotice('');try{const response=await fetch('/api/store/orders/my'),body=await response.json();if(response.status===401){setState('guest');return}if(!response.ok)throw new Error(body.error||'دریافت سفارش‌ها انجام نشد.');setItems(body.items||[]);setState('ready')}catch(error){setNotice(error.message);setState('error')}},[]);
  useEffect(()=>{load();const timer=window.setInterval(load,30000);return()=>window.clearInterval(timer)},[load]);
  return <main className="store-flow wrap">
    <Link className="shop-back" to="/shop"><ArrowLeft size={16}/> بازگشت به فروشگاه</Link>
    <section className="store-flow-hero"><span>🧸</span><div><p className="shop-kicker">همه‌چیز یک‌جا و برای خودت</p><h1>سفارش‌های من</h1><p>برای دیدن سفارش‌ها لازم نیست کد سفارش یا شماره‌ات را وارد کنی.</p></div><button className="btn ghost" type="button" onClick={load}><RefreshCw size={15}/> تازه‌سازی</button></section>
    {state==='guest'?<section className="store-signin-prompt"><span>🌷</span><b>برای دیدن سفارش‌ها وارد حسابت شو</b><p>بعد از ورود، سفارش‌های قبلی و تغییر وضعیت‌های تازه را همین‌جا می‌بینی.</p><Link className="shop-primary" to="/login?next=%2Fshop%2Forders">ورود یا ساخت حساب <ArrowLeft size={16}/></Link></section>
    :state==='loading'?<section className="store-signin-prompt"><span>🌱</span><b>داریم سفارش‌هایت را پیدا می‌کنیم…</b></section>
    :state==='error'?<section className="store-signin-prompt"><p className="store-action-message is-error">{notice}</p><button className="shop-primary" type="button" onClick={load}>تلاش دوباره</button></section>
    :items.length===0?<section className="store-signin-prompt"><span>🛍️</span><b>هنوز سفارشی نداری</b><p>هر وقت چیزی از فروشگاه انتخاب کنی، سفارش آن اینجا می‌ماند.</p><Link className="shop-primary" to="/shop">رفتن به فروشگاه <ArrowLeft size={16}/></Link></section>
    :<section className="store-my-orders">{items.map(order=>{const info=statusInfo[order.status]||statusInfo.awaiting_payment;const StatusIcon=info.icon;return <article className="store-my-order" key={order.id}>
      <div className="store-my-order-head"><div><small>{new Date(order.createdAt).toLocaleString('fa-IR')}</small><b>{info.title}</b></div><span className={`store-order-badge badge-${order.status}`}><StatusIcon size={15}/>{info.title}</span></div>
      <p className="store-my-order-note">{info.message}</p>
      <ul>{order.products.map((product,index)=><li key={index}><span>{product.productName} × {new Intl.NumberFormat('fa-IR').format(product.quantity)}</span><b>{toman(product.unitPriceRial*product.quantity)}</b></li>)}</ul>
      <div className="store-my-order-total"><span>جمع سفارش</span><b>{toman(order.subtotalRial)}</b></div>
      {order.paymentReference&&<small>شماره پیگیری ثبت‌شده: {order.paymentReference}</small>}
    </article>})}</section>}
    <p className="store-orders-refresh-note">اگر این صفحه باز باشد، وضعیت سفارش‌ها هر ۳۰ ثانیه تازه می‌شود. 🌼</p>
  </main>;
}
