import test from 'node:test'
import assert from 'node:assert/strict'
import { videoMime, selectVideoImages, slideFrame, VIDEO_SECONDS } from '../src/components/commerce/listingVideo.js'

test('MP4 support never falls back to WebM', () => {
 assert.equal(videoMime({ isTypeSupported: t => t === 'video/webm' }), '')
 assert.match(videoMime({ isTypeSupported: t => t.startsWith('video/mp4') }), /^video\/mp4/)
})
test('large galleries sample cover through final photo and small galleries keep all', () => {
 assert.deepEqual(selectVideoImages([1,2,3]), [1,2,3])
 assert.deepEqual(selectVideoImages(Array.from({length:20},(_,i)=>i)), [0,5,10,14,19])
 assert.deepEqual(selectVideoImages([1]), [1])
})
test('animation tolerates first-frame clock skew and ends within seven seconds', () => {
 assert.equal(slideFrame(-0.02, 3).index, 0)
 assert.equal(slideFrame(VIDEO_SECONDS, 3).index, 2)
 assert.equal(slideFrame(VIDEO_SECONDS, 1).blend, 0)
 assert.equal(slideFrame(0, 3).zoom, 1)
 assert.ok(slideFrame(2.2,3).blend > 0)
 assert.ok(slideFrame(7,3).zoom <= 1.045)
})
