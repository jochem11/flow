-- Someone's accountability in the project's Scrum Team (Scrum Guide 2020):
-- productOwner | scrumMaster | developer, or none. It gives no rights (that is
-- `role`); at most one Product Owner per project.
ALTER TABLE project_members ADD COLUMN scrum_role text;
