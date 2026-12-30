// Mirrors the backend contracts (ProtoMonitor.Component.Stats / .Proto, ProtoMonitor.API.Models).

export interface MessageTick {
  msgType: string;
  category: string | null;
  routingKey: string | null;
  seqNo: number;
  timestampUtc: string;
  sizeBytes: number;
  totalCount: number;
  rateHz: number;
}

export interface MessageEnvelope {
  msgType: string;
  category: string | null;
  routingKey: string | null;
  seqNo: number;
  timestampUtc: string;
  sizeBytes: number;
  json: unknown | null;
  decodeError: string | null;
  bodyHexPreview: string | null;
}

export interface TypeStat {
  msgType: string;
  category: string | null;
  totalCount: number;
  rateHz: number;
  lastSeenUtc: string | null;
  lastSizeBytes: number;
  seenOnWire: boolean;
}

export interface CatalogEntry {
  msgType: string;
  category: string | null;
  hasSchema: boolean;
}

export interface AboutInfo {
  icdName: string | null;
  icdVersion: string | null;
}

export interface IcdSchemaNode {
  name: string;
  type: string;
  note: string | null;
  isCollection: boolean;
  isEnum: boolean;
  children: IcdSchemaNode[];
}
