import { z } from 'zod';
import { isValidCalendarDate } from './dates';
import { SERVICES } from './sla';
import { ORDER_STAGES, STAGES } from './stages';

/** Zod schemas for domain values, shared by the seed import, the DB mapper and the API. */
export const serviceSchema = z.enum(SERVICES);
export const stageSchema = z.enum(STAGES);
export const orderStageSchema = z.enum(ORDER_STAGES);
export const calendarDateSchema = z.string().refine(isValidCalendarDate, 'must be a real date in YYYY-MM-DD form');
