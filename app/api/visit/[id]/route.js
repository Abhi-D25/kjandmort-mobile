import { applyCors } from '../../../../lib/cors.js'
import {
  buildVisitPayload,
  deleteVisit,
  errorResponse,
  readJsonBody,
  updateVisit,
  withSession
} from '../../../../lib/kjmort-rpc.js'

export const dynamic = 'force-dynamic'

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// PUT /api/visit/[id] - Update an existing restaurant visit
export async function PUT(request, { params }) {
  try {
    const row = await withSession(request, async session =>
      updateVisit(session, params.id, buildVisitPayload(await readJsonBody(request))))
    return applyCors(Response.json({ success: true, data: [row] }), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Failed to update visit'), request)
  }
}

// DELETE /api/visit/[id] - Delete a restaurant visit
export async function DELETE(request, { params }) {
  try {
    await withSession(request, session => deleteVisit(session, params.id))
    return applyCors(Response.json({ success: true }), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Failed to delete visit'), request)
  }
}
