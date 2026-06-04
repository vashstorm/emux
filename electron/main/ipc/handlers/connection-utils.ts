import type { ConnectionConfig as StoredConnectionConfig } from '../../config/types.js'
import type { ConnectionConfig } from '../../../shared/types.js'

type CompatibleStoredConnection = StoredConnectionConfig & {
  targetName?: string
  type?: string
  privateKeyPath?: string
  knownHostsPath?: string
}

export function getStoredConnectionTargetName(connection: StoredConnectionConfig): string {
  const compatible = connection as CompatibleStoredConnection
  return compatible.targetName ?? compatible.id ?? ''
}

export function getStoredConnectionType(connection: StoredConnectionConfig): string {
  const compatible = connection as CompatibleStoredConnection
  return compatible.type ?? compatible.connection_type ?? 'local'
}

export function toRendererConnection(connection: StoredConnectionConfig): ConnectionConfig {
  const compatible = connection as CompatibleStoredConnection
  const targetName = getStoredConnectionTargetName(connection)
  return {
    ...(compatible.id ? { id: compatible.id } : {}),
    targetName,
    type: getStoredConnectionType(connection),
    ...(compatible.host ? { host: compatible.host } : {}),
    ...(compatible.port ? { port: compatible.port } : {}),
    ...(compatible.user ? { user: compatible.user } : {}),
    ...((compatible.privateKeyPath ?? compatible.private_key_path)
      ? { privateKeyPath: compatible.privateKeyPath ?? compatible.private_key_path }
      : {}),
    ...((compatible.knownHostsPath ?? compatible.known_hosts_path)
      ? { knownHostsPath: compatible.knownHostsPath ?? compatible.known_hosts_path }
      : {}),
  }
}

export function toStoredConnection(connection: ConnectionConfig): StoredConnectionConfig {
  return {
    id: connection.id ?? connection.targetName,
    connection_type: connection.type,
    host: connection.host ?? '',
    port: connection.port ?? 0,
    user: connection.user ?? '',
    private_key_path: connection.privateKeyPath ?? '',
    known_hosts_path: connection.knownHostsPath ?? '',
  }
}
