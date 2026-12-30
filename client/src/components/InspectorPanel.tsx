import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Typography from '@mui/material/Typography';
import { useMonitor } from '../store';
import { api } from '../api';
import { monoFont } from '../theme';
import { IcdTree } from './IcdTree';
import { LiveView } from './LiveView';
import { Panel, PanelBody, Empty } from './ui';

type InspectorTab = 'icd' | 'live';

/**
 * Right-side inspector. Two tabs over the selected message type:
 *  - ICD Structure: the field/type tree from the ICD (understand the message shape).
 *  - Live: the decoded content of the actual message on the wire (the live message).
 * The rate graph stays in the center viewer.
 */
export function InspectorPanel() {
  const [tab, setTab] = useState<InspectorTab>('live');
  const selectedType = useMonitor((s) => s.selectedType);
  const catalog = useMonitor((s) => s.catalog);
  const seedLive = useMonitor((s) => s.seedLive);
  const category = selectedType ? catalog[selectedType]?.category : null;

  // Seed the Live tab with the last known message when a type is selected.
  useEffect(() => {
    if (!selectedType) return;
    let cancelled = false;
    api
      .latest(selectedType)
      .then((env) => {
        if (!cancelled && env) seedLive(env);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedType, seedLive]);

  return (
    <Panel>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          minHeight: 35,
        }}
      >
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{ minHeight: 35, '& .MuiTab-root': { minHeight: 35, py: 0, textTransform: 'none' } }}
        >
          <Tab value="live" label="Live" />
          <Tab value="icd" label="ICD Structure" />
        </Tabs>
        {category && (
          <Typography sx={{ ml: 'auto', pr: 1.25, fontSize: 11, color: 'text.secondary' }}>
            {category}
          </Typography>
        )}
      </Box>

      {tab === 'icd' ? (
        <PanelBody>
          {!selectedType ? (
            <Empty>Select a message to see its ICD structure.</Empty>
          ) : (
            <>
              <Box
                sx={{
                  px: 1.25,
                  pt: 0.75,
                  pb: 0.5,
                  fontFamily: monoFont,
                  fontSize: 13,
                  color: 'warning.light',
                  borderBottom: 1,
                  borderColor: 'divider',
                  position: 'sticky',
                  top: 0,
                  bgcolor: 'background.default',
                  zIndex: 1,
                }}
              >
                {selectedType}
              </Box>
              <IcdTree msgType={selectedType} />
            </>
          )}
        </PanelBody>
      ) : (
        <LiveView />
      )}
    </Panel>
  );
}
