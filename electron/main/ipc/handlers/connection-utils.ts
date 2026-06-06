import type { ConnectionConfig as StoredConnectionConfig } from '../../config/types.js'
import type { ConnectionConfig } from '../../../shared/types.js'

type CompatibleStoredConnection = StoredConnectionConfig & {
  targetName?: string
  target_name?: string
  type?: string
  privateKeyPath?: string
  knownHostsPath?: string
}

export function getStoredConnectionName(connection: StoredConnectionConfig): string {
  const compatible = connection as CompatibleStoredConnection
  return compatible.name ?? compatible.target_name ?? compatible.targetName ?? ''
}

export function getStoredConnectionType(connection: StoredConnectionConfig): string {
  const compatible = connection as CompatibleStoredConnection
  return compatible.type ?? compatible.connection_type ?? 'local'
}

export function toRendererConnection(connection: StoredConnectionConfig): ConnectionConfig {
  const name = getStoredConnectionName(connection)
  return {
    name,
    type: getStoredConnectionType(connection),
    ...(connection.host ? { host: connection.host } : {}),
    ...(connection.port ? { port: connection.port } : {}),
    ...(connection.user ? { user: connection.user } : {}),
    ...(connection.private_key_path
      ? { privateKeyPath: connection.private_key_path }
      : {}),
    ...(connection.known_hosts_path
      ? { knownHostsPath: connection.known_hosts_path }
      : {}),
  }
}

export function toStoredConnection(connection: ConnectionConfig): StoredConnectionConfig {
  return {
    name: connection.name,
    connection_type: connection.type,
    host: connection.host ?? '',
    port: connection.port ?? 0,
    user: connection.user ?? '',
    private_key_path: connection.privateKeyPath ?? '',
    known_hosts_path: connection.knownHostsPath ?? '',
  }
}
