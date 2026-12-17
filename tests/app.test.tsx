// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach,it,expect } from 'vitest';
import { render,screen,waitFor,cleanup,fireEvent } from '@testing-library/react';
import { App } from '../apps/web/src/main';
import { db } from '../apps/web/src/db';
afterEach(async()=>{cleanup();await db.points.clear();await db.outbox.clear();await db.receipts.clear();});
it('guarda sin receptor, incrementa WP, conserva grados y enfoca la siguiente entrada',async()=>{
 render(<App/>); await waitFor(()=>expect(screen.getByLabelText('Número de waypoint')).toBeTruthy());
 fireEvent.change(screen.getByLabelText('Número de waypoint'),{target:{value:'35'}});
 fireEvent.change(screen.getByLabelText('Minutos latitud'),{target:{value:'42987'}});
 fireEvent.change(screen.getByLabelText('Minutos longitud'),{target:{value:'21292'}});
 fireEvent.click(screen.getByRole('button',{name:/Guardar y enviar/}));
 await screen.findByText('WP35');
 await waitFor(()=>expect((screen.getByLabelText('Número de waypoint') as HTMLInputElement).value).toBe('36'));
 expect((screen.getByLabelText('Grados latitud') as HTMLInputElement).value).toBe('30');
 expect((screen.getByLabelText('Minutos latitud') as HTMLInputElement).value).toBe('');
 expect(document.activeElement).toBe(screen.getByLabelText('Minutos latitud'));
 expect(await db.outbox.count()).toBe(1);expect(await db.points.count()).toBe(1);
});
