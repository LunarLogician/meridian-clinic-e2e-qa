import {NextFunction, Request, Response} from 'express';
import {getManagementMetrics} from '../models/metricsModel.ts';

export async function getMetrics(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const metrics = await getManagementMetrics();
    res.status(200).json({metrics});
  } catch (err) {
    next(err);
  }
}
