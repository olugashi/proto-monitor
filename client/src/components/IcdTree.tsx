import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { IcdSchemaNode } from '../types';
import { api } from '../api';
import { useTheme } from '@mui/material/styles';
import { monoFont } from '../theme';

const cache = new Map<string, IcdSchemaNode | null>();

const treeSx = { fontFamily: monoFont, fontSize: 12 } as const;

export function IcdTree({ msgType }: { msgType: string }) {
  const [root, setRoot] = useState<IcdSchemaNode | null | undefined>(cache.get(msgType));

  useEffect(() => {
    let cancelled = false;
    if (cache.has(msgType)) {
      setRoot(cache.get(msgType));
      return;
    }
    setRoot(undefined); // show loading while (re)fetching
    api
      .schema(msgType)
      .then((n) => {
        cache.set(msgType, n); // cache successes only
        if (!cancelled) setRoot(n);
      })
      .catch(() => {
        // Do NOT negatively-cache: a transient failure (backend starting up) must not
        // permanently mark the type as schema-less. Next selection retries.
        if (!cancelled) setRoot(null);
      });
    return () => {
      cancelled = true;
    };
  }, [msgType]);

  if (root === undefined)
    return <Typography sx={{ ...treeSx, color: 'text.secondary', p: 1 }}>loading schema…</Typography>;
  if (root === null)
    return (
      <Typography sx={{ ...treeSx, color: 'text.secondary', p: 1 }}>not in the ICD</Typography>
    );

  return (
    <Box sx={{ ...treeSx, pt: 0.5, pb: 1, pl: 0.5 }}>
      {root.children.map((c, i) => (
        <IcdNode key={i} node={c} depth={0} />
      ))}
    </Box>
  );
}

function IcdNode({ node, depth }: { node: IcdSchemaNode; depth: number }) {
  const syntax = useTheme().palette.syntax;
  const hasChildren = node.children.length > 0;
  // Collapsible like a JSON tree: top level expanded, deeper levels and enum values collapsed by default.
  const [open, setOpen] = useState(depth < 1 && !node.isEnum);

  return (
    <Box sx={{ whiteSpace: 'nowrap' }}>
      <Box
        onClick={() => hasChildren && setOpen((o) => !o)}
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 0.5,
          px: 0.5,
          py: '1px',
          cursor: hasChildren ? 'pointer' : 'default',
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        <Box component="span" sx={{ width: 12, flex: 'none', textAlign: 'center', color: 'text.secondary', userSelect: 'none' }}>
          {hasChildren ? (open ? '▾' : '▸') : ''}
        </Box>
        <Box component="span" sx={{ color: syntax.key }}>{node.name}</Box>
        <Box component="span" sx={{ color: node.isCollection ? 'secondary.light' : 'text.secondary' }}>
          {node.type}
          {hasChildren && !open ? ' { … }' : ''}
        </Box>
        {node.note && <Box component="span" sx={{ color: syntax.number }}>[{node.note}]</Box>}
      </Box>
      {hasChildren && open && (
        <Box sx={{ pl: 1.5 }}>
          {node.children.map((c, i) => (
            <IcdNode key={i} node={c} depth={depth + 1} />
          ))}
        </Box>
      )}
    </Box>
  );
}
