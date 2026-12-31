import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Send, Loader2, X, Check } from 'lucide-react';
import { IterativeService } from './iterativeService';
import { SeqParallelFinalAnalysis } from '../components/SeqParallelFinalAnalysis';
import {
  SeqParallelAnalysisRecord,
  calculateSubtaskCount,
  calculateMPS,
  calculateTE,
  calculateCS,
  createRequestId,
  toIsoUtc,
  formatTimestampLocal,
  formatDuration,
  parseDependencyIds,
  inferTaskDomain,
  isConsistencyFlawed,
  appendEvaluationRecord,
  buildTaskEvaluation,
  ISAA_INSTRUCTION_TYPES,
  normalizeInstructionType,
  splitActionAndObject,
} from '../utils/evaluation';

const iterativeService = new IterativeService();

interface ChatMessage {
  id: number;
  type: 'user' | 'bot';
  content: string;
  timestamp: Date;
}

interface IterativeResults {
  sequential: string | null;
  parallel: string | null;
  comparison: string | null;
}

const escapeHtml = (value: string): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getBadgeColor = (type: string) => {
  const lower = (type || '').toLowerCase();
  if (lower.includes('simple')) return 'bg-blue-100 text-blue-800 border-blue-300';
  if (lower.includes('purpose') || lower.includes('goal')) return 'bg-purple-100 text-purple-800 border-purple-300';
  if (lower.includes('reason')) return 'bg-cyan-100 text-cyan-800 border-cyan-300';
  if (lower.includes('sequence') || lower.includes('sequential') || lower.includes('then')) return 'bg-amber-100 text-amber-800 border-amber-300';
  if (lower.includes('exclusive') || lower.includes('or')) return 'bg-emerald-100 text-emerald-800 border-emerald-300';
  if (lower.includes('mandatory') || lower.includes('and')) return 'bg-red-100 text-red-800 border-red-300';
  return 'bg-indigo-100 text-indigo-800 border-indigo-300';
};

const makeBadgeHtml = (stepNum: number, activeType: string, labelPrefix: string = 'Type: ') => {
  const badgeColor = getBadgeColor(activeType);
  const safeType = escapeHtml(activeType);
  return `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${badgeColor} border shadow-xs cursor-pointer hover:ring-2 hover:ring-blue-400 hover:scale-[1.02] transition-all my-1 select-none" data-edit-step="${stepNum}" data-current-type="${safeType}" title="Click to edit instruction type">${labelPrefix}<span class="underline decoration-dotted underline-offset-2 font-bold">${safeType}</span> <svg class="w-3.5 h-3.5 ml-0.5 inline opacity-80 pointer-events-none" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg></span>`;
};

const isLikelyInstructionType = (text: string): boolean => {
  const cleaned = (text || '').trim();
  if (!cleaned) return false;
  return /\b(instruction|simple|purpose|reason|sequence|sequential|exclusive|mandatory|goal|parallel)\b/i.test(
    cleaned
  );
};

const resolveStepNumber = (el: Element, fallback: number): number => {
  const text = (el.textContent || '').trim();
  const explicit = text.match(/^(?:step\s*)(\d+)\b/i);
  if (explicit) {
    const n = parseInt(explicit[1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const parent = el.parentElement;
  if (parent && parent.tagName === 'OL') {
    const startAttr = parseInt(parent.getAttribute('start') || '1', 10);
    const base = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
    const items = Array.from(parent.children).filter((c) => c.tagName === 'LI');
    const idx = items.indexOf(el);
    if (idx >= 0) return base + idx;
  }
  return fallback;
};

interface StepTimingMeta {
  startMs: number;
  endMs: number;
}

const distributeStepTimings = (
  totalSteps: number,
  startMs: number,
  endMs: number
): Array<{ startMs: number; endMs: number; startTime: string | null; endTime: string | null; durationMs: number }> => {
  if (totalSteps <= 0) return [];
  const safeStart = Number.isFinite(startMs) ? startMs : Date.now();
  const safeEnd = Number.isFinite(endMs) && endMs >= safeStart ? endMs : safeStart;
  const totalMs = Math.max(0, safeEnd - safeStart);
  const baseStep = Math.floor(totalMs / totalSteps);
  let remainder = totalMs - baseStep * totalSteps;
  let cursor = safeStart;
  return Array.from({ length: totalSteps }, (_, idx) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    const dur = baseStep + extra;
    const sMs = cursor;
    const eMs = idx === totalSteps - 1 ? safeEnd : cursor + dur;
    cursor = eMs;
    return {
      startMs: sMs,
      endMs: eMs,
      startTime: toIsoUtc(sMs),
      endTime: toIsoUtc(eMs),
      durationMs: Math.max(0, eMs - sMs),
    };
  });
};

const enhanceHtmlWithTypeBadges = (
  html: string,
  customTypes: Record<number, string> = {},
  timingMeta?: StepTimingMeta | null
): string => {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return html;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = doc.body;
  // Single source of truth per step: start from user overrides, then record original parsed types
  const resolvedStepTypes: Record<number, string> = { ...customTypes };

  const replaceInlineTypeInElement = (el: Element, stepNum: number, prefix: 'type' | 'arrow', rawText: string) => {
    const originalType = rawText.trim();
    if (!originalType) return;
    if (!resolvedStepTypes[stepNum]) {
      resolvedStepTypes[stepNum] = originalType;
    }
    const activeType = resolvedStepTypes[stepNum];
    const badgeHtml = makeBadgeHtml(stepNum, activeType, prefix === 'type' ? 'Type: ' : '→ ');
    const temp = doc.createElement('span');
    temp.innerHTML = badgeHtml;
    const badgeNode = temp.firstElementChild;
    if (!badgeNode) return;

    // Walk text nodes inside el (skipping already-created badges & nested lists)
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      const parentEl = current.parentElement;
      if (parentEl && !parentEl.closest('[data-edit-step]') && !(parentEl.closest('ol, ul') && parentEl.closest('ol, ul') !== el.parentElement && el.tagName === 'LI')) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    const pattern =
      prefix === 'type'
        ? /(Type:\s*)([^\n<]+)/i
        : /([→>–—-]\s*|->\s*)([^\n<]+)$/;

    for (const node of textNodes) {
      const val = node.nodeValue || '';
      const match = val.match(pattern);
      if (match && match.index !== undefined) {
        const before = val.slice(0, match.index);
        const after = val.slice(match.index + match[0].length);
        const parent = node.parentNode;
        if (!parent) continue;
        if (before) parent.insertBefore(doc.createTextNode(before), node);
        parent.insertBefore(badgeNode, node);
        if (after) parent.insertBefore(doc.createTextNode(after), node);
        parent.removeChild(node);
        return;
      }
    }
  };

  // Pass 1: Collect & enhance every <li> and <p> containing "Type:" or "→ <type>"
  let sequentialFallback = 0;
  const stepElements = Array.from(body.querySelectorAll('li, p'));
  for (const el of stepElements) {
    // Skip elements that wrap child <li>/<p> to avoid double processing
    if (el.tagName === 'P' && el.querySelector('p')) continue;
    const rawHtml = el.innerHTML || '';
    const textOnly = (el.textContent || '').trim();

    const typeMatch = textOnly.match(/Type:\s*([^\n|•]+)/i);
    if (typeMatch) {
      sequentialFallback++;
      const stepNum = resolveStepNumber(el, sequentialFallback);
      // Clean trailing fields like "Dependencies:" or "Consistency:" if on same line
      const cleanedType = typeMatch[1]
        .split(/(?:Dependencies:|Required state:|Resulting state:|Consistency:)/i)[0]
        .trim();
      if (cleanedType) {
        replaceInlineTypeInElement(el, stepNum, 'type', cleanedType);
        continue;
      }
    }

    // Arrow syntax inside <span> or inline text (e.g., "gather item 1 → Simple Instruction", "→ Instruction with Purpose")
    const arrowMatch = rawHtml.match(/(?:→|->|&rarr;)\s*([^<\n]+)/i);
    if (arrowMatch) {
      const cleanedType = arrowMatch[1].replace(/<[^>]+>/g, '').trim();
      if (isLikelyInstructionType(cleanedType)) {
        sequentialFallback++;
        const stepNum = resolveStepNumber(el, sequentialFallback);
        replaceInlineTypeInElement(el, stepNum, 'arrow', cleanedType);
      }
    }
  }

  // Pass 2: Sync Dependency / Execution Tables dynamically using header detection
  const tables = Array.from(body.querySelectorAll('table'));
  for (const table of tables) {
    const headerCells = Array.from(table.querySelectorAll('thead th, thead td, tr:first-child th'));
    const headers = headerCells.map((h) => (h.textContent || '').trim().toLowerCase());

    const stepColIdx = headers.findIndex((h) => h.includes('step'));
    const classColIdx = headers.findIndex(
      (h) =>
        h.includes('classification') ||
        h.includes('instruction type') ||
        h === 'type'
    );

    const rows = Array.from(table.querySelectorAll('tbody tr'));
    const dataRows =
      rows.length > 0 ? rows : Array.from(table.querySelectorAll('tr')).slice(1);

    for (const tr of dataRows) {
      const cells = Array.from(tr.querySelectorAll('td'));
      if (cells.length === 0) continue;

      const sIdx = stepColIdx >= 0 ? stepColIdx : 0;
      const cIdx = classColIdx >= 0 ? classColIdx : cells.length >= 4 ? 3 : -1;
      if (cIdx < 0 || cIdx >= cells.length || sIdx >= cells.length) continue;

      const stepText = (cells[sIdx].textContent || '').trim();
      const stepMatch = stepText.match(/\d+/);
      const stepNum = stepMatch ? parseInt(stepMatch[0], 10) : NaN;
      const cellText = (cells[cIdx].textContent || '').trim();

      if (
        (!isNaN(stepNum) && resolvedStepTypes[stepNum]) ||
        isLikelyInstructionType(cellText)
      ) {
        const activeType =
          (!isNaN(stepNum) && resolvedStepTypes[stepNum]) || cellText;
        if (!isNaN(stepNum) && !resolvedStepTypes[stepNum]) {
          resolvedStepTypes[stepNum] = activeType;
        }
        cells[cIdx].innerHTML = makeBadgeHtml(
          !isNaN(stepNum) ? stepNum : 0,
          activeType,
          ''
        );
      }
    }
  }

  // Pass 3: Re-sync every [data-edit-step] badge anywhere in the response so ALL occurrences match the single source of truth
  const allBadges = Array.from(body.querySelectorAll('[data-edit-step]'));
  for (const badge of allBadges) {
    const stepNum = parseInt(badge.getAttribute('data-edit-step') || '', 10);
    if (!Number.isFinite(stepNum) || stepNum <= 0) continue;
    const latestType = customTypes[stepNum] || resolvedStepTypes[stepNum];
    if (!latestType) continue;
    const prefix = badge.textContent?.trim().startsWith('Type:')
      ? 'Type: '
      : badge.textContent?.trim().startsWith('→')
      ? '→ '
      : '';
    badge.outerHTML = makeBadgeHtml(stepNum, latestType, prefix);
  }

  // Pass 4: Update any remaining plain text references like "Step N: <old type>" or summary blocks referencing step N's type
  if (Object.keys(customTypes).length > 0) {
    const blocks = Array.from(body.querySelectorAll('li, p, div, span'));
    for (const block of blocks) {
      if (block.querySelector('[data-edit-step], table, ol, ul, div')) continue;
      const text = block.textContent || '';
      const stepRef = text.match(/\bStep\s+(\d+)\b/i);
      if (!stepRef) continue;
      const stepNum = parseInt(stepRef[1], 10);
      const override = customTypes[stepNum];
      if (!override) continue;
      const typeRegex =
        /\b((?:Simple|Purpose-Driven|Goal-Driven|Sequential|Exclusive|Mandatory|Reason-Based)\s+Instruction|Instruction\s+(?:with|in)\s+(?:Purpose|Reason|Sequence|Goal))\b/gi;
      if (typeRegex.test(block.innerHTML)) {
        block.innerHTML = block.innerHTML.replace(typeRegex, escapeHtml(override));
      }
    }
  }

  // Pass 5 (GUARANTEE Dependency Table + START TIME / END TIME / DURATION (TE) / STATUS):
  // If the LLM omitted or truncated the Dependency Table, synthesize a complete
  // styled Dependency Table straight from the parsed steps so it ALWAYS renders.
  const depTables = Array.from(body.querySelectorAll('table')).filter((t) => {
    const hdr = (t.querySelector('thead, tr')?.textContent || '').toLowerCase();
    return hdr.includes('step') && (hdr.includes('depend') || hdr.includes('classification') || hdr.includes('object'));
  });

  if (depTables.length > 0) {
    // Append Start Time, End Time, Duration (TE), and Status columns (matching CustomFlow!)
    depTables.forEach((table) => {
      const theadRow = table.querySelector('thead tr');
      const headerText = (theadRow?.textContent || '').toLowerCase();
      const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
      const dataRows = bodyRows.length > 0 ? bodyRows : Array.from(table.querySelectorAll('tr')).slice(1);

      const headerCells = Array.from(theadRow?.querySelectorAll('th, td') || []);
      const consIdx = headerCells.findIndex((c) =>
        (c.textContent || '').toLowerCase().includes('consisten')
      );

      if (theadRow && !headerText.includes('start time')) {
        const extraHeaders = [
          { label: 'Start Time', cls: 'border border-gray-300 px-3 py-2 text-left bg-indigo-50 text-indigo-800 whitespace-nowrap' },
          { label: 'End Time', cls: 'border border-gray-300 px-3 py-2 text-left bg-indigo-50 text-indigo-800 whitespace-nowrap' },
          { label: 'Duration (TE)', cls: 'border border-gray-300 px-3 py-2 text-left bg-purple-50 text-purple-800 whitespace-nowrap' },
          { label: 'Status', cls: 'border border-gray-300 px-3 py-2 text-left whitespace-nowrap' },
        ];
        extraHeaders.forEach(({ label, cls }) => {
          const th = doc.createElement('th');
          th.className = cls;
          th.textContent = label;
          theadRow.appendChild(th);
        });
      }

      const rowTimings = timingMeta
        ? distributeStepTimings(dataRows.length, timingMeta.startMs, timingMeta.endMs)
        : [];

      dataRows.forEach((tr, idx) => {
        if (tr.querySelector('[data-timing-col="true"]')) return;
        const cells = Array.from(tr.querySelectorAll('td'));
        const consText = consIdx >= 0 ? (cells[consIdx]?.textContent || '').trim() : '';
        const flawed = isConsistencyFlawed(consText);
        const timing = rowTimings[idx];

        const makeTd = (text: string, cls: string) => {
          const td = doc.createElement('td');
          td.className = cls;
          td.setAttribute('data-timing-col', 'true');
          td.textContent = text;
          return td;
        };

        tr.appendChild(
          makeTd(
            timing ? formatTimestampLocal(timing.startTime) : '—',
            'border border-gray-300 px-3 py-1.5 font-mono text-xs text-indigo-800 whitespace-nowrap'
          )
        );
        tr.appendChild(
          makeTd(
            timing ? formatTimestampLocal(timing.endTime) : '—',
            'border border-gray-300 px-3 py-1.5 font-mono text-xs text-indigo-800 whitespace-nowrap'
          )
        );
        tr.appendChild(
          makeTd(
            timing ? formatDuration(timing.durationMs) : '—',
            'border border-gray-300 px-3 py-1.5 font-mono text-xs font-bold text-purple-800 whitespace-nowrap'
          )
        );
        const statusTd = doc.createElement('td');
        statusTd.className = 'border border-gray-300 px-3 py-1.5 whitespace-nowrap';
        statusTd.setAttribute('data-timing-col', 'true');
        statusTd.innerHTML = flawed
          ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300">✕ FAILED</span>`
          : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">✓ SUCCESS</span>`;
        tr.appendChild(statusTd);
      });
    });
  } else {
    const stepEntries: Array<{
      step: number;
      dependsOn: string;
      action: string;
      object: string;
      classification: string;
      consistency: string;
    }> = [];

    const fallbackItems = Array.from(body.querySelectorAll('ol li'));
    const seenSteps = new Set<number>();
    let seqIdx = 0;

    for (const li of fallbackItems) {
      const stepNum = resolveStepNumber(li, ++seqIdx);
      if (seenSteps.has(stepNum)) continue;
      seenSteps.add(stepNum);

      const text = (li.textContent || '').trim();
      const strong = li.querySelector('strong');
      const desc = strong
        ? (strong.textContent || '').trim()
        : text.split(/(?:Required state:|Type:|→|->|Dependencies:)/i)[0].trim();

      const depMatch = text.match(/Dependencies?:\s*([^\n|•]+)/i);
      const rawDep = depMatch ? depMatch[1].trim() : '';
      const dependsOn =
        rawDep && rawDep.toLowerCase() !== 'none'
          ? rawDep.replace(/step\s*/gi, '').trim() || (stepNum === 1 ? 'None' : String(stepNum - 1))
          : stepNum === 1
          ? 'None'
          : String(stepNum - 1);

      const classification =
        customTypes[stepNum] ||
        resolvedStepTypes[stepNum] ||
        normalizeInstructionType(text);

      const { action, object } = splitActionAndObject(null, desc, desc);

      stepEntries.push({
        step: stepNum,
        dependsOn,
        action,
        object,
        classification,
        consistency: stepNum === 1 ? 'N/A' : 'Yes',
      });
    }

    if (stepEntries.length > 0) {
      stepEntries.sort((a, b) => a.step - b.step);
      const timings = timingMeta
        ? distributeStepTimings(stepEntries.length, timingMeta.startMs, timingMeta.endMs)
        : [];
      const wrapper = doc.createElement('div');
      wrapper.className = 'mt-6';
      const rowsHtml = stepEntries
        .map((row, i) => {
          const t = timings[i];
          return `
          <tr class="${i % 2 === 1 ? 'bg-gray-50' : 'bg-white'}">
            <td class="border border-gray-300 px-3 py-1.5 font-semibold">${row.step}</td>
            <td class="border border-gray-300 px-3 py-1.5">${escapeHtml(row.dependsOn)}</td>
            <td class="border border-gray-300 px-3 py-1.5">${escapeHtml(row.action)}</td>
            <td class="border border-gray-300 px-3 py-1.5">${escapeHtml(row.object)}</td>
            <td class="border border-gray-300 px-3 py-1.5">${makeBadgeHtml(row.step, row.classification, '')}</td>
            <td class="border border-gray-300 px-3 py-1.5">${escapeHtml(row.consistency)}</td>
            <td class="border border-gray-300 px-3 py-1.5 font-mono text-xs text-indigo-800 whitespace-nowrap">${t ? formatTimestampLocal(t.startTime) : '—'}</td>
            <td class="border border-gray-300 px-3 py-1.5 font-mono text-xs text-indigo-800 whitespace-nowrap">${t ? formatTimestampLocal(t.endTime) : '—'}</td>
            <td class="border border-gray-300 px-3 py-1.5 font-mono text-xs font-bold text-purple-800 whitespace-nowrap">${t ? formatDuration(t.durationMs) : '—'}</td>
            <td class="border border-gray-300 px-3 py-1.5 whitespace-nowrap"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">✓ SUCCESS</span></td>
          </tr>`;
        })
        .join('');

      wrapper.innerHTML = `
        <h3 class="text-xl font-semibold text-purple-700 mb-2">🔗 Dependency &amp; Step Timing Table</h3>
        <div class="overflow-x-auto">
          <table class="min-w-full table-auto border-collapse border border-gray-300 text-sm">
            <thead class="bg-gray-100">
              <tr>
                <th class="border border-gray-300 px-3 py-2 text-left">Step</th>
                <th class="border border-gray-300 px-3 py-2 text-left">Depends On</th>
                <th class="border border-gray-300 px-3 py-2 text-left">Action</th>
                <th class="border border-gray-300 px-3 py-2 text-left">Object</th>
                <th class="border border-gray-300 px-3 py-2 text-left">Classification</th>
                <th class="border border-gray-300 px-3 py-2 text-left">Consistency</th>
                <th class="border border-gray-300 px-3 py-2 text-left bg-indigo-50 text-indigo-800 whitespace-nowrap">Start Time</th>
                <th class="border border-gray-300 px-3 py-2 text-left bg-indigo-50 text-indigo-800 whitespace-nowrap">End Time</th>
                <th class="border border-gray-300 px-3 py-2 text-left bg-purple-50 text-purple-800 whitespace-nowrap">Duration (TE)</th>
                <th class="border border-gray-300 px-3 py-2 text-left whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>`;
      body.appendChild(wrapper);
    }
  }

  return body.innerHTML;
};

interface InteractivePlanViewProps {
  title: string;
  headerBg: string;
  htmlContent: string;
  method: 'sequential' | 'parallel';
  customTypes: Record<number, string>;
  timingMeta?: StepTimingMeta | null;
  onEditType: (method: 'sequential' | 'parallel', stepNumber: number, currentType: string) => void;
}

const InteractivePlanView: React.FC<InteractivePlanViewProps> = ({
  title,
  headerBg,
  htmlContent,
  method,
  customTypes,
  timingMeta,
  onEditType,
}) => {
  const enhancedHtml = useMemo(() => {
    return enhanceHtmlWithTypeBadges(htmlContent, customTypes, timingMeta);
  }, [htmlContent, customTypes, timingMeta]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('[data-edit-step]');
    if (target) {
      const stepNum = target.getAttribute('data-edit-step');
      const currentType = target.getAttribute('data-current-type') || '';
      if (stepNum) {
        onEditType(method, parseInt(stepNum, 10), currentType);
      }
    }
  };

  return (
    <div className="bg-white/90 backdrop-blur-sm rounded-xl border border-gray-200 shadow-lg overflow-hidden">
      <div className={`${headerBg} px-4 sm:px-6 py-3 flex items-center justify-between`}>
        <h3 className="text-lg sm:text-xl font-semibold text-white">{title}</h3>
        <span className="text-xs text-white/80 hidden sm:inline-block">
          💡 Click any instruction type badge to edit
        </span>
      </div>
      <div className="p-4 sm:p-6 overflow-y-auto" onClick={handleClick}>
        <div
          className="prose max-w-none text-sm sm:text-base"
          dangerouslySetInnerHTML={{ __html: enhancedHtml }}
        />
      </div>
    </div>
  );
};

const parseSeqParallelAnalysis = (
  html: string,
  executionMode: 'Sequential' | 'Parallel',
  taskName: string,
  requestId: string,
  startMs: number,
  endMs: number,
  customTypes: Record<number, string>
): SeqParallelAnalysisRecord => {
  const doc = typeof DOMParser !== 'undefined'
    ? new DOMParser().parseFromString(html, 'text/html')
    : null;

  const domainAttr = doc
    ?.querySelector('[data-task-domain]')
    ?.getAttribute('data-task-domain')
    ?.trim();
  const taskDomain =
    domainAttr && !/CONCISE_1_TO_3_WORD_DOMAIN/i.test(domainAttr)
      ? domainAttr
      : inferTaskDomain(taskName);

  const parsedSteps: SeqParallelAnalysisRecord['steps'] = [];
  const objectsSet = new Set<string>();

  if (doc) {
    // Gather step descriptions from list items first
    const descByStep: Record<number, string> = {};
    const typeByStep: Record<number, string> = {};
    const listItems = Array.from(doc.querySelectorAll('li'));
    let liCounter = 0;
    for (const li of listItems) {
      const hasType = /Type:/i.test(li.textContent || '') || /(?:→|->)\s*/.test(li.innerHTML || '');
      if (!hasType) continue;
      liCounter++;
      const stepNum = resolveStepNumber(li, liCounter);
      const strong = li.querySelector('strong');
      const rawDesc = strong
        ? (strong.textContent || '').trim()
        : (li.textContent || '')
            .split(/(?:Required state:|Type:|→|->)/i)[0]
            .trim();
      if (rawDesc) descByStep[stepNum] = rawDesc;

      const tMatch = (li.textContent || '').match(/Type:\s*([^\n|•]+)/i);
      const aMatch = (li.innerHTML || '').match(/(?:→|->|&rarr;)\s*([^<\n]+)/i);
      const rawType = tMatch
        ? tMatch[1].split(/(?:Dependencies:|Required state:|Resulting state:|Consistency:)/i)[0].trim()
        : aMatch
        ? aMatch[1].replace(/<[^>]+>/g, '').trim()
        : '';
      if (rawType) typeByStep[stepNum] = rawType;
    }

    // Parse the Dependency Table for accurate Step, Depends On, Objects, Classification, Consistency
    const tables = Array.from(doc.querySelectorAll('table'));
    for (const table of tables) {
      const headerCells = Array.from(table.querySelectorAll('thead th, thead td, tr:first-child th'));
      const headers = headerCells.map((h) => (h.textContent || '').trim().toLowerCase());
      const stepIdx = headers.findIndex((h) => h.includes('step'));
      const depIdx = headers.findIndex((h) => h.includes('depends'));
      const objIdx = headers.findIndex((h) => h.includes('object'));
      const classIdx = headers.findIndex(
        (h) => h.includes('classification') || h.includes('instruction type') || h === 'type'
      );
      const consIdx = headers.findIndex((h) => h.includes('consistency'));
      if (stepIdx < 0 && classIdx < 0) continue;

      const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
      const dataRows = bodyRows.length > 0 ? bodyRows : Array.from(table.querySelectorAll('tr')).slice(1);
      dataRows.forEach((tr, rowIdx) => {
        const cells = Array.from(tr.querySelectorAll('td'));
        if (cells.length === 0) return;
        const sText = (cells[stepIdx >= 0 ? stepIdx : 0]?.textContent || '').trim();
        const sMatch = sText.match(/\d+/);
        const stepNum = sMatch ? parseInt(sMatch[0], 10) : rowIdx + 1;
        const dependsOn = depIdx >= 0 ? (cells[depIdx]?.textContent || '—').trim() : '—';
        const objectsRaw = objIdx >= 0 ? (cells[objIdx]?.textContent || '').trim() : '';
        const classification =
          customTypes[stepNum] ||
          (classIdx >= 0 ? (cells[classIdx]?.textContent || '').trim() : '') ||
          typeByStep[stepNum] ||
          '—';
        const consistency = consIdx >= 0 ? (cells[consIdx]?.textContent || '—').trim() : '—';
        const flawed = isConsistencyFlawed(consistency);

        const { action: stepAct, object: stepObj } = splitActionAndObject(
          objectsRaw,
          descByStep[stepNum] || '',
          taskName
        );
        const combinedAO = `${stepAct} → ${stepObj}`;
        objectsSet.add(stepObj);

        parsedSteps.push({
          step: stepNum,
          instruction: descByStep[stepNum] || `Step ${stepNum}`,
          classification:
            classification && classification !== '—'
              ? classification
              : normalizeInstructionType(descByStep[stepNum]),
          actionObject: combinedAO,
          dependsOn:
            dependsOn && dependsOn !== '—'
              ? dependsOn
              : stepNum === 1
              ? 'None'
              : String(stepNum - 1),
          consistency:
            consistency && consistency !== '—'
              ? consistency
              : stepNum === 1
              ? 'N/A'
              : 'Yes',
          status: flawed ? 'FAILED' : 'SUCCESS',
        });
      });
      break;
    }

    // Fallback if table wasn't found — extract real Action, Object, Depends On, Consistency
    if (parsedSteps.length === 0) {
      Object.keys(descByStep)
        .map((k) => parseInt(k, 10))
        .sort((a, b) => a - b)
        .forEach((num) => {
          const { action: stepAct, object: stepObj } = splitActionAndObject(
            null,
            descByStep[num],
            taskName
          );
          objectsSet.add(stepObj);
          parsedSteps.push({
            step: num,
            instruction: descByStep[num],
            classification:
              customTypes[num] ||
              typeByStep[num] ||
              normalizeInstructionType(descByStep[num]),
            actionObject: `${stepAct} → ${stepObj}`,
            dependsOn: num === 1 ? 'None' : String(num - 1),
            consistency: num === 1 ? 'N/A' : 'Yes',
            status: 'SUCCESS',
          });
        });
    }
  }

  const stepTimings = distributeStepTimings(parsedSteps.length, startMs, endMs);
  parsedSteps.forEach((step, idx) => {
    const t = stepTimings[idx];
    if (t) {
      step.startTime = t.startTime;
      step.endTime = t.endTime;
      step.durationMs = t.durationMs;
    }
  });

  const totalTasks = parsedSteps.length;
  const totalSubtasks = calculateSubtaskCount(totalTasks);
  const completedSteps = parsedSteps.filter((s) => s.status === 'SUCCESS').length;
  const failedSteps = parsedSteps.filter((s) => s.status !== 'SUCCESS');
  const maxProgressScore = calculateMPS(completedSteps, totalTasks);
  const teMs = calculateTE(startMs, endMs);
  const speed = calculateCS(maxProgressScore, teMs, 'sec');
  const taskStatus: SeqParallelAnalysisRecord['taskStatus'] =
    totalTasks > 0 && failedSteps.length === 0 ? 'SUCCESS' : 'FAILED';
  const { action: allActions, object: allObjects } = splitActionAndObject(
    null,
    parsedSteps.map((s) => s.instruction).join(' '),
    taskName,
    Array.from(objectsSet)
  );
  const actionObject = `${allActions} → ${allObjects}`;

  const executionResult =
    taskStatus === 'SUCCESS'
      ? `${executionMode} execution completed all ${totalTasks} tasks (${totalSubtasks} subtasks) successfully without flaws.`
      : `${executionMode} execution finished with flaw(s) in ${failedSteps
          .map((s) => `Step ${s.step}`)
          .join(', ')} (${completedSteps}/${totalTasks} passed).`;

  return {
    requestId,
    executionMode,
    taskName,
    taskDomain,
    actionObject,
    totalTasks,
    totalSubtasks,
    startTime: toIsoUtc(startMs),
    endTime: toIsoUtc(endMs),
    startMs,
    endMs,
    totalExecutionTimeMs: teMs,
    speed,
    maxProgressScore,
    taskStatus,
    executionResult,
    steps: parsedSteps,
  };
};

function Iterative() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string>('');
  const [results, setResults] = useState<IterativeResults>({
    sequential: null,
    parallel: null,
    comparison: null,
  });
  const [executionMeta, setExecutionMeta] = useState<{
    requestId: string;
    taskName: string;
    sequential?: { startMs: number; endMs: number };
    parallel?: { startMs: number; endMs: number };
  } | null>(null);

  const [customStepTypes, setCustomStepTypes] = useState<{
    sequential: Record<number, string>;
    parallel: Record<number, string>;
  }>({
    sequential: {},
    parallel: {},
  });

  const [editingStep, setEditingStep] = useState<{
    method: 'sequential' | 'parallel';
    stepNumber: number;
    currentType: string;
  } | null>(null);

  const [customTypeInput, setCustomTypeInput] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, results]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: Date.now(),
      type: 'user',
      content: inputValue,
      timestamp: new Date(),
    };

    const requestId = createRequestId('SP');
    setMessages((prev) => [...prev, userMessage]);
    const currentTask = inputValue;
    setInputValue('');
    setIsLoading(true);
    setLoadingStatus('Generating Sequential Plan (Step 1/3)...');
    setResults({ sequential: null, parallel: null, comparison: null });
    setExecutionMeta({ requestId, taskName: currentTask });
    setCustomStepTypes({ sequential: {}, parallel: {} });
    setEditingStep(null);

    try {
      const botMessage: ChatMessage = {
        id: Date.now() + 1,
        type: 'bot',
        content: `Analyzing "${currentTask}" across Sequential, Step-by-Step Parallel, and Comparison methods...`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, botMessage]);

      // 1. Sequential Method (monotonic performance.now() + wall-clock UTC timing)
      const seqStartMs = Date.now();
      const seqPerfStart = typeof performance !== 'undefined' ? performance.now() : 0;
      const sequentialResult = await iterativeService.callSequentialMethod(currentTask);
      const seqElapsedMs =
        typeof performance !== 'undefined'
          ? Math.max(0, Math.round(performance.now() - seqPerfStart))
          : Date.now() - seqStartMs;
      const seqEndMs = seqStartMs + seqElapsedMs;
      setResults((prev) => ({ ...prev, sequential: sequentialResult }));
      setExecutionMeta((prev) =>
        prev ? { ...prev, sequential: { startMs: seqStartMs, endMs: seqEndMs } } : prev
      );

      // Persist Sequential research trial immediately for PhD Excel analysis
      try {
        const seqAnalysis = parseSeqParallelAnalysis(
          sequentialResult,
          'Sequential',
          currentTask,
          requestId,
          seqStartMs,
          seqEndMs,
          {}
        );
        appendEvaluationRecord(
          buildTaskEvaluation({
            requestId,
            taskId: `${requestId}-SEQ`,
            flowName: 'SeqParallelo',
            model: 'openai/gpt-oss-120b',
            taskCategory: seqAnalysis.taskDomain,
            actionObject: seqAnalysis.actionObject,
            taskName: currentTask,
            goalDefinition: `Sequential plan for: ${currentTask}`,
            steps: seqAnalysis.steps.map((s) => ({
              requestId,
              taskId: `${requestId}-SEQ`,
              stepId: s.step,
              description: s.instruction,
              mandatory: true,
              executionMode: 'SEQUENTIAL',
              dependencyIds: parseDependencyIds(s.dependsOn),
              startTime: s.startTime || seqAnalysis.startTime,
              endTime: s.endTime || seqAnalysis.endTime,
              startMs: s.startTime ? new Date(s.startTime).getTime() : seqStartMs,
              endMs: s.endTime ? new Date(s.endTime).getTime() : seqEndMs,
              durationMs: typeof s.durationMs === 'number' ? s.durationMs : seqAnalysis.totalExecutionTimeMs,
              status: s.status,
              classification: s.classification,
              consistency: s.consistency,
              actionObject: s.actionObject,
            })),
            taskStartMs: seqStartMs,
            taskEndMs: seqEndMs,
          })
        );
      } catch (persistErr) {
        console.warn('Could not persist sequential analysis record:', persistErr);
      }

      setLoadingStatus('Generating Step-by-Step Parallel Plan (Step 2/3)...');
      await new Promise((r) => setTimeout(r, 700));

      // 2. Parallel Method (monotonic performance.now() + wall-clock UTC timing)
      const parStartMs = Date.now();
      const parPerfStart = typeof performance !== 'undefined' ? performance.now() : 0;
      const parallelResult = await iterativeService.callParallelMethod(currentTask);
      const parElapsedMs =
        typeof performance !== 'undefined'
          ? Math.max(0, Math.round(performance.now() - parPerfStart))
          : Date.now() - parStartMs;
      const parEndMs = parStartMs + parElapsedMs;
      setResults((prev) => ({ ...prev, parallel: parallelResult }));
      setExecutionMeta((prev) =>
        prev ? { ...prev, parallel: { startMs: parStartMs, endMs: parEndMs } } : prev
      );

      // Persist Parallel research trial immediately for PhD Excel analysis
      try {
        const parAnalysis = parseSeqParallelAnalysis(
          parallelResult,
          'Parallel',
          currentTask,
          requestId,
          parStartMs,
          parEndMs,
          {}
        );
        appendEvaluationRecord(
          buildTaskEvaluation({
            requestId,
            taskId: `${requestId}-PAR`,
            flowName: 'SeqParallelo',
            model: 'openai/gpt-oss-120b',
            taskCategory: parAnalysis.taskDomain,
            actionObject: parAnalysis.actionObject,
            taskName: currentTask,
            goalDefinition: `Parallel plan for: ${currentTask}`,
            steps: parAnalysis.steps.map((s) => ({
              requestId,
              taskId: `${requestId}-PAR`,
              stepId: s.step,
              description: s.instruction,
              mandatory: true,
              executionMode: 'PARALLEL',
              dependencyIds: parseDependencyIds(s.dependsOn),
              startTime: s.startTime || parAnalysis.startTime,
              endTime: s.endTime || parAnalysis.endTime,
              startMs: s.startTime ? new Date(s.startTime).getTime() : parStartMs,
              endMs: s.endTime ? new Date(s.endTime).getTime() : parEndMs,
              durationMs: typeof s.durationMs === 'number' ? s.durationMs : parAnalysis.totalExecutionTimeMs,
              status: s.status,
              classification: s.classification,
              consistency: s.consistency,
              actionObject: s.actionObject,
            })),
            taskStartMs: parStartMs,
            taskEndMs: parEndMs,
          })
        );
      } catch (persistErr) {
        console.warn('Could not persist parallel analysis record:', persistErr);
      }

      setLoadingStatus('Comparing Methods & Trade-offs (Step 3/3)...');
      await new Promise((r) => setTimeout(r, 700));

      // 3. Feature Comparison Method (isolated so Sequential/Parallel results stay safe even on transient error)
      try {
        const comparisonResult = await iterativeService.callFeatureComparison(currentTask);
        setResults((prev) => ({ ...prev, comparison: comparisonResult }));
      } catch (compErr) {
        console.warn('Comparison generation failed; Sequential & Parallel plans preserved:', compErr);
        setResults((prev) => ({
          ...prev,
          comparison: `<div class="p-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">Comparison table could not be generated (${compErr instanceof Error ? compErr.message : 'API error'}). Sequential and Parallel results above are preserved.</div>`,
        }));
      }

      const completionMessage: ChatMessage = {
        id: Date.now() + 2,
        type: 'bot',
        content: `Complete analysis for "${currentTask}" generated below. You can click any instruction type badge to customize it.`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, completionMessage]);
    } catch (error) {
      const errorMessage: ChatMessage = {
        id: Date.now() + 3,
        type: 'bot',
        content: `Sorry, I encountered an error processing your request: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
      setLoadingStatus('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleOpenEdit = (
    method: 'sequential' | 'parallel',
    stepNumber: number,
    currentType: string
  ) => {
    setEditingStep({ method, stepNumber, currentType });
    setCustomTypeInput(customStepTypes[method][stepNumber] || currentType);
  };

  const handleSaveStepType = () => {
    if (!editingStep || !customTypeInput.trim()) return;

    const updatedMethodTypes = {
      ...customStepTypes[editingStep.method],
      [editingStep.stepNumber]: customTypeInput.trim(),
    };

    setCustomStepTypes((prev) => ({
      ...prev,
      [editingStep.method]: updatedMethodTypes,
    }));

    // Sync the manual classification edit immediately into persisted Excel evaluation log
    if (executionMeta) {
      const isSeq = editingStep.method === 'sequential';
      const html = isSeq ? results.sequential : results.parallel;
      const meta = isSeq ? executionMeta.sequential : executionMeta.parallel;
      if (html && meta) {
        try {
          const analysis = parseSeqParallelAnalysis(
            html,
            isSeq ? 'Sequential' : 'Parallel',
            executionMeta.taskName,
            executionMeta.requestId,
            meta.startMs,
            meta.endMs,
            updatedMethodTypes
          );
          appendEvaluationRecord(
            buildTaskEvaluation({
              requestId: executionMeta.requestId,
              taskId: `${executionMeta.requestId}-${isSeq ? 'SEQ' : 'PAR'}`,
              flowName: 'SeqParallelo',
              model: 'openai/gpt-oss-120b',
              taskCategory: analysis.taskDomain,
              actionObject: analysis.actionObject,
              taskName: executionMeta.taskName,
              goalDefinition: `${isSeq ? 'Sequential' : 'Parallel'} plan for: ${executionMeta.taskName}`,
              steps: analysis.steps.map((s) => ({
                requestId: executionMeta.requestId,
                taskId: `${executionMeta.requestId}-${isSeq ? 'SEQ' : 'PAR'}`,
                stepId: s.step,
                description: s.instruction,
                mandatory: true,
                executionMode: isSeq ? 'SEQUENTIAL' : 'PARALLEL',
                dependencyIds: parseDependencyIds(s.dependsOn),
                startTime: s.startTime || analysis.startTime,
                endTime: s.endTime || analysis.endTime,
                startMs: s.startTime ? new Date(s.startTime).getTime() : meta.startMs,
                endMs: s.endTime ? new Date(s.endTime).getTime() : meta.endMs,
                durationMs:
                  typeof s.durationMs === 'number'
                    ? s.durationMs
                    : analysis.totalExecutionTimeMs,
                status: s.status,
                classification: s.classification,
                consistency: s.consistency,
                actionObject: s.actionObject,
              })),
              taskStartMs: meta.startMs,
              taskEndMs: meta.endMs,
            })
          );
        } catch (err) {
          console.warn('Could not sync edited SeqParallelo step type to Excel log:', err);
        }
      }
    }

    setEditingStep(null);
  };

  const finalAnalysisRecords = useMemo<SeqParallelAnalysisRecord[]>(() => {
    if (!executionMeta) return [];
    const list: SeqParallelAnalysisRecord[] = [];
    if (results.sequential && executionMeta.sequential) {
      list.push(
        parseSeqParallelAnalysis(
          results.sequential,
          'Sequential',
          executionMeta.taskName,
          executionMeta.requestId,
          executionMeta.sequential.startMs,
          executionMeta.sequential.endMs,
          customStepTypes.sequential
        )
      );
    }
    if (results.parallel && executionMeta.parallel) {
      list.push(
        parseSeqParallelAnalysis(
          results.parallel,
          'Parallel',
          executionMeta.taskName,
          executionMeta.requestId,
          executionMeta.parallel.startMs,
          executionMeta.parallel.endMs,
          customStepTypes.parallel
        )
      );
    }
    return list;
  }, [results.sequential, results.parallel, executionMeta, customStepTypes]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 flex flex-col">
      {/* Header */}
      <div className="text-center mb-6 sm:mb-8 pt-4 sm:pt-6 px-4">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 mb-2">
          <h1 className="text-2xl sm:text-3xl lg:text-5xl font-bold text-slate-900 tracking-tight text-center sm:text-left">
            SeqParallelo -
          </h1>
          <div className="h-10">
            <img src="krama.png" alt="Krama" className="h-10 object-contain" />
          </div>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 border border-indigo-200 shadow-xs text-[11px] sm:text-xs font-semibold text-indigo-700">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          ISAA Comparative Sequencing Framework • Sequential vs. Parallel Benchmark
        </div>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pb-4">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Welcome Message */}
          {messages.length === 0 && !isLoading && (
            <div className="text-center py-8 sm:py-12">
              <div className="bg-white/80 backdrop-blur-sm rounded-xl p-6 sm:p-8 shadow-lg border border-white/20 max-w-2xl mx-auto">
                <h2 className="text-xl sm:text-2xl font-semibold text-gray-800 mb-4">
                  Welcome to SeqParallelo
                </h2>
                <p className="text-gray-600 mb-6">
                  Enter a task description below and I'll analyze it using three different methods:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                  <div className="bg-blue-50 p-3 rounded-lg">
                    <h3 className="font-medium text-blue-800">Sequential Method</h3>
                  </div>
                  <div className="bg-purple-50 p-3 rounded-lg">
                    <h3 className="font-medium text-purple-800">Step-by-Step Parallel Method</h3>
                  </div>
                  <div className="bg-green-50 p-3 rounded-lg">
                    <h3 className="font-medium text-green-800">Comparison</h3>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-xs sm:max-w-md lg:max-w-lg xl:max-w-2xl rounded-lg p-4 shadow-sm ${
                  message.type === 'user'
                    ? 'bg-blue-500 text-white'
                    : 'bg-white text-gray-800 border border-gray-200'
                }`}
              >
                <p className="break-words">{message.content}</p>
                <div className="text-xs opacity-70 mt-2">
                  {message.timestamp.toLocaleTimeString()}
                </div>
              </div>
            </div>
          ))}

          {/* Results Display */}
          {(results.sequential || results.parallel || results.comparison) && (
            <div className="space-y-6">
              {/* Sequential Method Result with Custom Edit */}
              {results.sequential && (
                <InteractivePlanView
                  title="Sequential Completion Method"
                  headerBg="bg-blue-600"
                  htmlContent={results.sequential}
                  method="sequential"
                  customTypes={customStepTypes.sequential}
                  timingMeta={executionMeta?.sequential || null}
                  onEditType={handleOpenEdit}
                />
              )}

              {/* Parallel Method Result with Custom Edit */}
              {results.parallel && (
                <InteractivePlanView
                  title="Step-by-Step Parallel Method"
                  headerBg="bg-purple-600"
                  htmlContent={results.parallel}
                  method="parallel"
                  customTypes={customStepTypes.parallel}
                  timingMeta={executionMeta?.parallel || null}
                  onEditType={handleOpenEdit}
                />
              )}

              {/* Feature Comparison Result */}
              {results.comparison && (
                <div className="bg-white/90 backdrop-blur-sm rounded-xl border border-gray-200 shadow-lg overflow-hidden">
                  <div className="bg-green-600 px-4 sm:px-6 py-3">
                    <h3 className="text-lg sm:text-xl font-semibold text-white">Comparison</h3>
                  </div>
                  <div className="p-4 sm:p-6 overflow-y-auto">
                    <div
                      className="prose max-w-none text-sm sm:text-base"
                      dangerouslySetInnerHTML={{ __html: results.comparison }}
                    />
                  </div>
                </div>
              )}

              {/* Comprehensive Final Analysis for BOTH Sequential & Parallel + Download Excel */}
              {finalAnalysisRecords.length > 0 && (
                <SeqParallelFinalAnalysis records={finalAnalysisRecords} />
              )}
            </div>
          )}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex justify-center py-8">
              <div className="bg-white/90 backdrop-blur-sm rounded-xl p-6 shadow-lg border border-gray-200">
                <div className="flex items-center space-x-3">
                  <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                  <div>
                    <p className="text-gray-800 font-medium">{loadingStatus || 'Processing your task...'}</p>
                    <p className="text-sm text-gray-600">ISAA Multi-Method Planning Analysis</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Edit Type Modal */}
      {editingStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-gray-200 max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-bold">
                  {editingStep.stepNumber}
                </div>
                <h3 className="font-semibold text-gray-900 text-base">
                  Edit Instruction Type (Step {editingStep.stepNumber})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingStep(null)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-gray-600 mb-3">
              Select an ISAA Protocol instruction type below:
            </p>

            {/* Select Option Cards (No Dropdown, No Typing) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-5">
              {ISAA_INSTRUCTION_TYPES.map((type) => {
                const isSelected = normalizeInstructionType(customTypeInput) === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setCustomTypeInput(type)}
                    className={`text-left text-xs px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-200 font-semibold'
                        : 'bg-gray-50 hover:bg-blue-50 text-gray-800 border-gray-200 hover:border-blue-300 font-medium'
                    }`}
                  >
                    <span>{type}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStep(null)}
                className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveStepType}
                disabled={!customTypeInput.trim()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Input Area */}
      <div className="border-t border-gray-200 bg-white/80 backdrop-blur-sm p-4 flex-shrink-0 shadow-lg">
        <div className="max-w-6xl mx-auto">
          <div className="flex gap-3 sm:gap-4">
            <div className="flex-1">
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Enter your task description (e.g., 'Verify 5 UPS and approve 3 switches in the laboratory.')"
                className="w-full p-3 sm:p-4 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none bg-white shadow-sm text-sm sm:text-base"
                rows={2}
                disabled={isLoading}
              />
            </div>
            <button
              onClick={handleSendMessage}
              disabled={!inputValue.trim() || isLoading}
              className={`px-4 sm:px-6 py-3 sm:py-4 rounded-lg font-medium transition-all duration-200 flex items-center gap-2 ${
                inputValue.trim() && !isLoading
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:shadow-lg transform hover:scale-105'
                  : 'bg-gray-300 text-gray-500 cursor-not-allowed'
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
              <span className="hidden sm:inline">
                {isLoading ? 'Processing...' : 'Analyze'}
              </span>
            </button>
          </div>
          <div className="text-xs text-gray-500 mt-2 text-center sm:text-left">
            Press Enter to send • {(inputValue || '').length}/500 characters
          </div>
        </div>
      </div>
    </div>
  );
}

export default Iterative;
