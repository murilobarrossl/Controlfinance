export default function ProfileSettings({ user }) {
  return (
    <div className="privacidade__profile">
      <dl className="privacidade__profile-data">
        <div>
          <dt>Nome</dt>
          <dd>{user?.name}</dd>
        </div>
        <div>
          <dt>E-mail</dt>
          <dd>{user?.email}</dd>
        </div>
      </dl>
    </div>
  );
}
