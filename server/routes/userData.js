/**
 * User data sync: GET returns everything, PUT /:key replaces one collection.
 */
import { Router } from 'express';
import { getUserData, setUserData } from '../services/userData.js';

export const userDataRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

userDataRouter.get(
  '/',
  asyncRoute(async (_req, res) => {
    res.json({ success: true, data: await getUserData() });
  }),
);

userDataRouter.put(
  '/:key',
  asyncRoute(async (req, res) => {
    res.json({ success: true, data: await setUserData(String(req.params.key), req.body?.value) });
  }),
);
