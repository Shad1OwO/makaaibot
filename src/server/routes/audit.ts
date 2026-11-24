import { Router } from "express";
import { parseQuery } from "../lib/http.js";
import { auditQuerySchema } from "../../shared/schemas.js";
import { listAudit } from "../db/repos.js";
import type { AuditEntry, Paginated } from "../../shared/types.js";

export const auditRouter = Router();

auditRouter.get("/", (req, res, next) => {
  try {
    const query = parseQuery(auditQuerySchema, req.query);
    const result = listAudit(req.guildId!, query.search, query.page, query.pageSize);
    const body: Paginated<AuditEntry> = {
      items: result.items,
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    };
    res.json(body);
  } catch (error) {
    next(error);
  }
});
