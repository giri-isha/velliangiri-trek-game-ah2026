import { io } from 'socket.io-client';
export const socket = io(); // same origin; Vite proxies it in dev
if (import.meta.env.DEV) window.socket = socket; // lets a dev-server test script drive the game

// Your place in a room, kept for this tab, so a dropped connection or a reload takes it back (mid-climb too)
let seat = JSON.parse(sessionStorage.getItem('seat') || 'null');
export const takeSeat = (s) => { seat = s; sessionStorage.setItem('seat', JSON.stringify(s)); };
let connected = false;
socket.on('connect', () => {
  const again = connected; connected = true;
  if (!seat) return;
  socket.emit('room:join', seat, (res) => {
    if (res?.ok) return takeSeat({ ...seat, token: res.token }); // a fresh secret each time
    seat = null; sessionStorage.removeItem('seat');
    if (again) location.reload(); // the room has gone on without you: start afresh
  });
});
