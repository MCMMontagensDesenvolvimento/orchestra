import { BookOpen, Bot, ClipboardList, Coins, Laptop, Layers3, ShieldCheck } from 'lucide-react';
import type { Assistant } from '@/types';

export function OrchestraAssistantIcon({ assistant }: { assistant: Pick<Assistant, 'name' | 'area'> }) {
  const context = `${assistant.name} ${assistant.area ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const Icon = /isolamento|seguranca|sst|compliance|epis?\b|saude/.test(context) ? ShieldCheck
    : /rag|conhecimento|document/.test(context) ? BookOpen
      : /projeto|planejamento/.test(context) ? ClipboardList
        : /custo|financeir|orcamento|rateio/.test(context) ? Coins
          : /homolog|e2e|teste/.test(context) ? Layers3
            : /corporate|readonly|mcp|integrac/.test(context) ? Laptop : Bot;
  return <Icon aria-hidden="true" />;
}
