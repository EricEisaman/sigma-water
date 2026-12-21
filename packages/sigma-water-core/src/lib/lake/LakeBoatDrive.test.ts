import { describe, expect, test } from 'vitest';
import { LakeBoatDrive } from './LakeBoatDrive';
import { center } from './LakeWorld';

describe('lake launch driving', () => {
  test('accelerates, steers and brakes within the lake', () => {
    const drive = new LakeBoatDrive();
    let pose = { x: 11.2, z: 168.2, yaw: 0 };
    for (let i = 0; i < 120; i++) pose = drive.update(pose.x, pose.z, pose.yaw, 1, 0, 1 / 60);
    expect(pose.z).toBeGreaterThan(170);
    const speed = drive.speed;
    for (let i = 0; i < 30; i++) pose = drive.update(pose.x, pose.z, pose.yaw, 1, 1, 1 / 60);
    expect(pose.yaw).not.toBe(0);
    for (let i = 0; i < 120; i++) pose = drive.update(pose.x, pose.z, pose.yaw, -1, 0, 1 / 60);
    expect(drive.speed).toBeLessThan(speed);
    expect(pose.z).toBeGreaterThanOrEqual(166);
    expect(pose.z).toBeLessThanOrEqual(246);
  });

  test.each([
    [-1, -1],
    [1, 1],
  ])('steering input %i turns in direction %i', (input, direction) => {
    const drive = new LakeBoatDrive();
    let pose = { x: center(200), z: 200, yaw: 0 };
    for (let i = 0; i < 30; i++) pose = drive.update(pose.x, pose.z, pose.yaw, 1, input, 1 / 60);
    expect(Math.sign(pose.yaw)).toBe(direction);
  });

  test('paddling propels the kayak and releasing slows it', () => {
    const drive = new LakeBoatDrive();
    let pose = { x: center(200), z: 200, yaw: 0 };
    for (let i = 0; i < 60; i++) pose = drive.update(pose.x, pose.z, pose.yaw, 1, 0, 1 / 60, true);
    expect(pose.z).toBeGreaterThan(201);
    const speed = drive.speed;
    for (let i = 0; i < 60; i++) pose = drive.update(pose.x, pose.z, pose.yaw, 0, 0, 1 / 60, true);
    expect(drive.speed).toBeLessThan(speed);
  });
});
