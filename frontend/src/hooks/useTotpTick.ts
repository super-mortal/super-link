import { useSyncExternalStore } from 'react';

/**
 * 全局 1 秒 TOTP 计时（R43 / R47）。
 *
 * 为什么是模块级订阅 + 单个 setInterval：卡片 / 列表 / 表格同屏可能出现几十个动态码，
 * 每个实例各起一个定时器既浪费又会造成「同一时刻不同实例的剩余秒数不一致」。
 * 这里第一个订阅者启动唯一计时器、最后一个退订时停止，所有动态码共用同一个时间快照。
 *
 * 为什么用 useSyncExternalStore：快照是「最近一次 tick 的时间戳」，每秒变化一次，
 * React 只在快照变化时重渲染订阅组件；调用方拿到的就是可用于 totpRemaining 的毫秒时间。
 */
const listeners = new Set<() => void>();
let tickAt = Date.now();
let timer: number | null = null;

const notify = () => {
  tickAt = Date.now();
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (listeners.size === 1) {
    // 首个订阅者启动时先对齐一次时间戳，避免沿用上一位订阅者退订前的旧快照
    tickAt = Date.now();
    timer = window.setInterval(notify, 1000);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
};

const getSnapshot = () => tickAt;

/** 返回最近一次全局 tick 的毫秒时间戳；每秒更新一次 */
export const useTotpTick = (): number => useSyncExternalStore(subscribe, getSnapshot);
