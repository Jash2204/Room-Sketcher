/**
 * Room tabs: switch the active room, add / duplicate / rename / delete rooms.
 * Only shown once — a single-room project still shows the bar so the "+ Room"
 * affordance is discoverable.
 */
import { useScene } from '@ui/store';

export function RoomTabs() {
  const rooms = useScene((s) => s.project.rooms);
  const activeId = useScene((s) => s.project.activeRoomId);
  const s = useScene.getState;

  const rename = (id: string, current: string) => {
    const name = window.prompt('Room name', current);
    if (name?.trim()) s().renameRoom(id, name.trim());
  };

  return (
    <div className="room-tabs">
      <span className="room-tabs-label">Rooms</span>
      {rooms.map((room) => {
        const active = room.id === activeId;
        return (
          <div key={room.id} className={`room-tab${active ? ' active' : ''}`}>
            <button
              className="room-tab-name"
              onClick={() => s().setActiveRoom(room.id)}
              onDoubleClick={() => rename(room.id, room.name)}
              title={active ? 'Double-click to rename' : `Switch to ${room.name}`}
            >
              {room.name}
            </button>
            {active ? (
              <>
                <button
                  className="room-tab-mini"
                  onClick={() => s().duplicateRoom(room.id)}
                  title="Duplicate this room"
                >
                  ⧉
                </button>
                <button
                  className="room-tab-mini"
                  disabled={rooms.length <= 1}
                  onClick={() => {
                    if (window.confirm(`Delete "${room.name}" and its furniture?`))
                      s().removeRoom(room.id);
                  }}
                  title={
                    rooms.length <= 1 ? 'A project needs at least one room' : 'Delete this room'
                  }
                >
                  🗑
                </button>
              </>
            ) : null}
          </div>
        );
      })}
      <button className="room-tab-add" onClick={() => s().addRoom()} title="Add another room">
        + Room
      </button>
    </div>
  );
}
