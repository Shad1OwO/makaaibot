import { Router } from "express";
import { parseQuery } from "../lib/http.js";
import { memberListQuerySchema } from "../../shared/schemas.js";
import { memberCaseSummary, refreshExpiredCases } from "../db/repos.js";
import type { MemberRisk, Paginated } from "../../shared/types.js";

export const membersRouter = Router();

membersRouter.get("/", (req, res, next) => {
  try {
    const query = parseQuery(memberListQuerySchema, req.query);
    const resources = req.guildResources!;
    refreshExpiredCases(resources.guildId);
    const summaries = memberCaseSummary(resources.guildId);
    const search = query.search.toLowerCase();

    const items: MemberRisk[] = resources.members
      .filter((member) => {
        if (!search) return true;
        return (
          member.username.toLowerCase().includes(search) ||
          member.displayName.toLowerCase().includes(search) ||
          member.id === search
        );
      })
      .map((member) => {
        const summary = summaries.get(member.id);
        const caseCount = summary?.count ?? 0;
        const warnCount = summary?.warns ?? 0;
        const risk: MemberRisk["risk"] = caseCount === 0 ? "clean" : warnCount >= 2 || caseCount >= 3 ? "high" : "watch";
        return {
          member,
          caseCount,
          warnCount,
          lastCaseAt: summary?.lastAt ?? null,
          risk,
        };
      });

    items.sort((a, b) => {
      if (query.sort === "name") return a.member.displayName.localeCompare(b.member.displayName);
      if (query.sort === "risk") {
        const weight = { high: 0, watch: 1, clean: 2 } as const;
        const diff = weight[a.risk] - weight[b.risk];
        if (diff !== 0) return diff;
      }
      const aJoined = a.member.joinedAt ? new Date(a.member.joinedAt).getTime() : 0;
      const bJoined = b.member.joinedAt ? new Date(b.member.joinedAt).getTime() : 0;
      return bJoined - aJoined;
    });

    const total = items.length;
    const start = (query.page - 1) * query.pageSize;
    const body: Paginated<MemberRisk> = {
      items: items.slice(start, start + query.pageSize),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
    res.json(body);
  } catch (error) {
    next(error);
  }
});
