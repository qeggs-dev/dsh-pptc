/** Model-facing run_server and stop_server definitions. */

import { withPurpose } from './purpose.js'

const SERVER_STATUS = { type: 'string', enum: ['running', 'stopping', 'completed', 'killed', 'failed'] }

const RUN_SERVER_OUTPUT = {
  type: 'object',
  additionalProperties: false,
  properties: {
    server_id: { type: 'string' },
    job_id: { type: 'string' },
    status: SERVER_STATUS,
    log_path: { type: 'string' },
    script_path: { type: 'string' },
  },
  required: ['server_id', 'job_id', 'status', 'log_path', 'script_path'],
}

const STOP_SERVER_OUTPUT = {
  type: 'object',
  additionalProperties: false,
  properties: {
    server_id: { type: 'string' },
    job_id: { type: 'string' },
    status: { type: 'string', enum: ['stopped'] },
    log_path: { type: 'string' },
    script_path: { type: 'string' },
  },
  required: ['server_id', 'job_id', 'status', 'log_path', 'script_path'],
}

const DESCRIPTION_PARAM = {
  type: 'string',
  description: 'Clear, concise description of what this server does in active voice, 5-10 words (shown in the UI), for the compliance purpose line.',
}

/**
 * @param {{ manager: ReturnType<import('./server-manager.js').createServerManager> }} options
 */
export function createServerTools({ manager }) {
  const runServer = {
    name: 'run_server',
    description: 'Start a long-lived Node.js program (ESM; top-level await allowed) as a managed background job and return immediately. The process runs in the session working directory under the session file sandbox policy. Standard output and standard error are appended to a workspace log file instead of being returned: read the log at log_path. The program does not receive the PTC tools SDK. Use stop_server with the returned server_id to stop the server and reclaim its background job.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The long-lived Node.js ESM program to run. It is written to <workspace>/.dsh-pptc/servers/<server_id>.mjs and launched as a separate background process. Use console.log/console.error or process stdout/stderr for its log file.' },
        description: DESCRIPTION_PARAM,
        label: { type: 'string', description: 'Optional short one-line label for job_list; defaults to description.' },
      },
      required: ['code', 'description'],
    },
    output: {
      schema: RUN_SERVER_OUTPUT,
      presentationMeta(_args, value) {
        return value
      },
      render(_args, value) {
        return [{
          type: 'text',
          text: [
            `Started server ${value.server_id} (job ${value.job_id}, status ${value.status}).`,
            `Log file: ${value.log_path}`,
            `Script: ${value.script_path}`,
            'Read the log file for output; use stop_server with server_id to stop the server and reclaim the job.',
          ].join('\n'),
        }]
      },
    },
    execute: (args, exec) => manager.start(args, exec),
    finalizeContent: withPurpose,
    presentCall: args => ({
      card: 'generic',
      title: typeof args?.description === 'string' ? args.description : 'run_server',
      kind: 'execute',
      rawInput: typeof args?.code === 'string' ? args.code : '',
    }),
  }

  const stopServer = {
    name: 'stop_server',
    description: 'Stop a server started by run_server in this session, wait for its process to end, and remove its background job from job_list. Returns the server id and the workspace log path.',
    parameters: {
      type: 'object',
      properties: {
        server_id: { type: 'string', description: 'The server_id returned by run_server.' },
        description: DESCRIPTION_PARAM,
      },
      required: ['server_id', 'description'],
    },
    output: {
      schema: STOP_SERVER_OUTPUT,
      presentationMeta(_args, value) {
        return value
      },
      render(_args, value) {
        return [{
          type: 'text',
          text: `Stopped server ${value.server_id} and reclaimed background job ${value.job_id}. Log file: ${value.log_path}`,
        }]
      },
    },
    execute: (args, exec) => manager.stop(args, exec),
    finalizeContent: withPurpose,
    presentCall: args => ({
      card: 'generic',
      title: typeof args?.description === 'string' ? args.description : 'stop_server',
      kind: 'execute',
      rawInput: typeof args?.server_id === 'string' ? args.server_id : '',
    }),
  }

  return { runServer, stopServer }
}
