import { useEffect, useState } from 'react';
import { Panel, PanelGroup } from 'react-resizable-panels';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Divider from '@mui/material/Divider';
import SettingsIcon from '@mui/icons-material/Settings';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import LightModeIcon from '@mui/icons-material/LightMode';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useMonitor, typesNeedingContent } from './store';
import { useColorMode } from './colorMode';
import { hub } from './hub';
import { api } from './api';
import { MessageList } from './components/MessageList';
import { InspectorPanel } from './components/InspectorPanel';
import { GraphPanel } from './components/GraphPanel';
import { LogTabs } from './components/LogTabs';
import { AboutDialog } from './components/AboutDialog';
import { ClientSettingsDialog } from './components/ClientSettingsDialog';
import { ResizeHandle } from './components/ui';

const CONNECTION_COLOR: Record<string, string> = {
  connected: '#66bb6a',
  connecting: '#ffa726',
  disconnected: '#f44336',
};

export function App() {
  const { mode, toggle } = useColorMode();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const menuOpen = Boolean(menuAnchor);
  const closeMenu = () => setMenuAnchor(null);
  const runFromMenu = (action: () => void) => () => {
    closeMenu();
    action();
  };
  const connection = useMonitor((s) => s.connection);
  const applyCatalog = useMonitor((s) => s.applyCatalog);
  const applyStats = useMonitor((s) => s.applyStats);

  // Bootstrap: start hub, load catalog, poll stats, keep subscriptions in sync.
  useEffect(() => {
    void hub.start();

    api.catalog().then(applyCatalog).catch(() => {});
    api.stats().then(applyStats).catch(() => {});
    const poll = setInterval(() => {
      api.stats().then(applyStats).catch(() => {});
    }, 3000);

    let last = '';
    const unsub = useMonitor.subscribe((s) => {
      const wanted = typesNeedingContent(s).sort().join(',');
      if (wanted !== last) {
        last = wanted;
        void hub.syncSubscriptions(wanted ? wanted.split(',') : []);
      }
    });

    return () => {
      clearInterval(poll);
      unsub();
    };
  }, [applyCatalog, applyStats]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      {/* Top app bar */}
      <Stack
        direction="row"
        alignItems="center"
        sx={{
          height: 32,
          flex: '0 0 auto',
          bgcolor: 'primary.dark',
          color: 'common.white',
          px: 1.25,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Tooltip title="Menu">
          <IconButton
            onClick={(e) => setMenuAnchor(e.currentTarget)}
            aria-label="Menu"
            aria-haspopup="true"
            aria-expanded={menuOpen ? 'true' : undefined}
            sx={{ color: 'common.white', p: 0.25, mr: 0.75 }}
          >
            <SettingsIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
        <Box sx={{ fontSize: 13, fontWeight: 600, letterSpacing: 0.2 }}>Proto Monitor</Box>
        <Stack direction="row" alignItems="center" spacing={0.75} sx={{ ml: 'auto', fontSize: 12 }}>
          <Box
            sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: CONNECTION_COLOR[connection] ?? '#f44336' }}
          />
          <span>
            {connection === 'connected' ? 'Connected' : connection === 'connecting' ? 'Connecting…' : 'Disconnected'}
          </span>
        </Stack>
      </Stack>

      <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <PanelGroup direction="horizontal" style={{ flex: 1 }}>
          <Panel defaultSize={18} minSize={12}>
            <MessageList />
          </Panel>
          <ResizeHandle direction="horizontal" />
          <Panel defaultSize={54} minSize={28}>
            <PanelGroup direction="vertical">
              <Panel defaultSize={62} minSize={20}>
                <GraphPanel />
              </Panel>
              <ResizeHandle direction="vertical" />
              <Panel defaultSize={38} minSize={12}>
                <LogTabs />
              </Panel>
            </PanelGroup>
          </Panel>
          <ResizeHandle direction="horizontal" />
          <Panel defaultSize={28} minSize={16}>
            <InspectorPanel />
          </Panel>
        </PanelGroup>
      </Box>

      <Menu
        anchorEl={menuAnchor}
        open={menuOpen}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      >
        <MenuItem onClick={runFromMenu(toggle)}>
          <ListItemIcon>
            {mode === 'dark' ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
          </ListItemIcon>
          <ListItemText>{mode === 'dark' ? 'Switch to day mode' : 'Switch to night mode'}</ListItemText>
        </MenuItem>
        <MenuItem onClick={runFromMenu(() => setSettingsOpen(true))}>
          <ListItemIcon>
            <UploadFileIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Load ICD…</ListItemText>
        </MenuItem>
        <Divider />
        <MenuItem onClick={runFromMenu(() => setAboutOpen(true))}>
          <ListItemIcon>
            <InfoOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>About</ListItemText>
        </MenuItem>
      </Menu>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <ClientSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </Box>
  );
}
