// Projects API used by the app. Every function is async and goes to one of two backends:
//   projects-cloud.js  Supabase (when js/config.js has a Supabase URL)
//   projects-local.js  this browser only (localStorage), used for local dev and tests
// Functions: listMine, getProject, createProject, updateProject, deleteProject,
//   markCompleted, reopen, publish, unpublish, listCommunity, myLikes, like, unlike,
//   fork, getOrCreateShareToken, getSharedProject, importProject,
//   reportProject, isModerator, moderationQueue, moderateProject (reports + moderation)

import { enabled as cloud } from './cloud.js';
import * as local from './projects-local.js';

export const isCloud = cloud;
export const { COLUMNS, EMPTY_CONTENT } = local;
const impl = cloud ? await import('./projects-cloud.js') : local;

const wrap = (name) => async (...args) => impl[name](...args);
export const listMine = wrap('listMine');
export const getProject = wrap('getProject');
export const createProject = wrap('createProject');
export const updateProject = wrap('updateProject');
export const deleteProject = wrap('deleteProject');
export const markCompleted = wrap('markCompleted');
export const reopen = wrap('reopen');
export const publish = wrap('publish');
export const unpublish = wrap('unpublish');
export const listCommunity = wrap('listCommunity');
export const myLikes = wrap('myLikes');
export const like = wrap('like');
export const unlike = wrap('unlike');
export const fork = wrap('fork');
export const getOrCreateShareToken = wrap('getOrCreateShareToken');
export const getSharedProject = wrap('getSharedProject');
export const reportProject = wrap('reportProject');
export const isModerator = wrap('isModerator');
export const moderationQueue = wrap('moderationQueue');
export const moderateProject = wrap('moderateProject');

export async function importProject(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const content = data.content && Array.isArray(data.content.objects) ? data.content
    : Array.isArray(data.objects) ? data : null;
  if (!content) throw new Error("That file isn't a robot project.");
  return createProject({ title: data.title || content.name || 'Imported robot', description: data.description || '', content });
}
