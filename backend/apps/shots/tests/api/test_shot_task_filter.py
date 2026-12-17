from http import HTTPStatus

import pytest


pytestmark = pytest.mark.django_db


@pytest.fixture
def member_project(auth_user, project, project_membership_factory):
    project_membership_factory(user=auth_user, project=project)
    return project


def _list_url(project, query=""):
    return f"/api/v1/projects/{project.id}/shots/{query}"


def _filters_url(project):
    return f"/api/v1/projects/{project.id}/shot-filters/"


def _ids(response):
    return {item["id"] for item in response.json()["items"]}


class TestShotTaskFilterOptions:
    def test_includes_only_tasks_assigned_to_visible_shots(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        assigned_task = task_factory(project=member_project)
        shot = shot_factory(project=member_project)
        shot_task_factory(shot=shot, task=assigned_task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert len(body["task_options"]) == 1
        assert body["task_options"][0]["id"] == assigned_task.id
        assert body["task_options"][0]["name"] == assigned_task.name

    def test_excludes_tasks_not_assigned_to_any_shot(
        self,
        auth_client,
        member_project,
        task_factory,
    ):
        task_factory(project=member_project)

        body = auth_client.get(_filters_url(member_project)).json()

        assert body["task_options"] == []

    def test_task_assigned_to_multiple_shots_appears_once(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        for _ in range(3):
            shot_task_factory(shot=shot_factory(project=member_project), task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert len(body["task_options"]) == 1
        assert body["task_options"][0]["id"] == task.id

    def test_excludes_tasks_not_visible_to_user(
        self,
        auth_client,
        member_project,
        user_factory,
        shot_factory,
        task_factory,
        shot_task_factory,
        project_membership_factory,
    ):
        # auth_user has full access (member_project fixture), so they
        # see all shots and all tasks assigned to them.
        task = task_factory(project=member_project)
        shot = shot_factory(project=member_project)
        shot_task_factory(shot=shot, task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert len(body["task_options"]) == 1
        assert body["task_options"][0]["id"] == task.id

    def test_sorted_by_name_then_code(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(
            project=member_project, name="Удалить тросы", code="CLN5290"
        )
        task_b = task_factory(
            project=member_project, name="Замена неба", code="SKY4821"
        )
        for task in (task_a, task_b):
            shot_task_factory(shot=shot_factory(project=member_project), task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert body["task_options"][0]["id"] == task_b.id
        assert body["task_options"][1]["id"] == task_a.id

    def test_includes_id_code_and_name(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project, name="Тестовая", code="TES1234")
        shot_task_factory(shot=shot_factory(project=member_project), task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert body["task_options"][0] == {
            "id": task.id,
            "code": "TES1234",
            "name": "Тестовая",
        }

    def test_different_tasks_same_type_both_appear(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        cleanup_type = member_project.company.task_types.get(abbreviation="CLN")
        task_a = task_factory(
            project=member_project, type=cleanup_type, name="Чистка A"
        )
        task_b = task_factory(
            project=member_project, type=cleanup_type, name="Чистка B"
        )
        for task in (task_a, task_b):
            shot_task_factory(shot=shot_factory(project=member_project), task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert len(body["task_options"]) == 2
        ids = {t["id"] for t in body["task_options"]}
        assert ids == {task_a.id, task_b.id}

    def test_no_member_gets_404(self, auth_client, project, project_membership_factory):
        response = auth_client.get(_filters_url(project))

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_has_no_tasks_is_true_when_some_shots_have_no_tasks(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        shot_task_factory(shot=shot_factory(project=member_project), task=task)
        shot_factory(project=member_project)  # no tasks

        body = auth_client.get(_filters_url(member_project)).json()

        assert body["has_no_tasks"] is True

    def test_has_no_tasks_is_false_when_all_shots_have_tasks(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        shot_task_factory(shot=shot_factory(project=member_project), task=task)
        shot_task_factory(shot=shot_factory(project=member_project), task=task)

        body = auth_client.get(_filters_url(member_project)).json()

        assert body["has_no_tasks"] is False


class TestFilterShotsByTask:
    def test_returns_only_shots_with_the_specific_task(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(project=member_project, name="Замена неба")
        task_b = task_factory(project=member_project, name="Удалить тросы")
        shot_a = shot_factory(project=member_project)
        shot_b = shot_factory(project=member_project)
        shot_task_factory(shot=shot_a, task=task_a)
        shot_task_factory(shot=shot_b, task=task_b)

        response = auth_client.get(_list_url(member_project, f"?task={task_a.id}"))

        assert _ids(response) == {shot_a.id}
        assert response.json()["total"] == 1

    def test_multiple_ids_work_as_or(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(project=member_project, name="Замена неба")
        task_b = task_factory(project=member_project, name="Удалить тросы")
        shot_a = shot_factory(project=member_project)
        shot_b = shot_factory(project=member_project)
        shot_task_factory(shot=shot_a, task=task_a)
        shot_task_factory(shot=shot_b, task=task_b)

        response = auth_client.get(
            _list_url(member_project, f"?task={task_a.id},{task_b.id}")
        )

        assert _ids(response) == {shot_a.id, shot_b.id}
        assert response.json()["total"] == 2

    def test_shot_with_both_selected_tasks_is_listed_once(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(project=member_project, name="Замена неба")
        task_b = task_factory(project=member_project, name="Удалить тросы")
        shot = shot_factory(project=member_project)
        shot_task_factory(shot=shot, task=task_a)
        shot_task_factory(shot=shot, task=task_b)

        body = auth_client.get(
            _list_url(member_project, f"?task={task_a.id},{task_b.id}")
        ).json()

        assert len(body["items"]) == 1
        assert body["total"] == 1

    def test_none_selects_shots_without_any_tasks(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        with_task = shot_factory(project=member_project)
        without_task = shot_factory(project=member_project)
        shot_task_factory(shot=with_task, task=task)

        response = auth_client.get(_list_url(member_project, "?task=none"))

        assert _ids(response) == {without_task.id}
        assert response.json()["total"] == 1

    def test_task_with_unassigned_worker_not_in_none(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
        user_factory,
    ):
        user = user_factory()
        task = task_factory(project=member_project)
        with_unassigned_task = shot_factory(project=member_project)
        shot_task_factory(shot=with_unassigned_task, task=task, assignee=user)
        without_task = shot_factory(project=member_project)

        response = auth_client.get(_list_url(member_project, "?task=none"))

        assert _ids(response) == {without_task.id}

    def test_task_and_none_combined(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(project=member_project, name="Замена неба")
        with_task = shot_factory(project=member_project)
        without_task = shot_factory(project=member_project)
        shot_task_factory(shot=with_task, task=task_a)

        response = auth_client.get(_list_url(member_project, f"?task={task_a.id},none"))

        assert _ids(response) == {with_task.id, without_task.id}
        assert response.json()["total"] == 2

    def test_combines_with_status_filter(
        self,
        auth_client,
        member_project,
        shot_factory,
        shot_status_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        wanted_status = shot_status_factory(company=member_project.company)
        other_status = shot_status_factory(company=member_project.company)
        match = shot_factory(project=member_project, status=wanted_status)
        wrong_status = shot_factory(project=member_project, status=other_status)
        shot_task_factory(shot=match, task=task)
        shot_task_factory(shot=wrong_status, task=task)

        response = auth_client.get(
            _list_url(member_project, f"?task={task.id}&status={wanted_status.id}")
        )

        assert _ids(response) == {match.id}

    def test_combines_with_assignee_filter(
        self,
        auth_client,
        member_project,
        user_factory,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task = task_factory(project=member_project)
        anna = user_factory()
        match = shot_factory(project=member_project)
        other_task = task_factory(project=member_project)
        wrong_task = shot_factory(project=member_project)
        shot_task_factory(shot=match, task=task, assignee=anna)
        shot_task_factory(shot=wrong_task, task=other_task, assignee=anna)

        response = auth_client.get(
            _list_url(member_project, f"?task={task.id}&assigned_to={anna.id}")
        )

        assert _ids(response) == {match.id}

    def test_group_list_supports_the_filter(
        self,
        auth_client,
        member_project,
        shot_group_factory,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        group = shot_group_factory(project=member_project)
        task = task_factory(project=member_project)
        match = shot_factory(project=member_project, groups=[group])
        shot_task_factory(shot=match, task=task)

        response = auth_client.get(
            f"/api/v1/shot-groups/{group.id}/shots/?task={task.id}"
        )

        assert _ids(response) == {match.id}

    def test_unknown_task_id_returns_empty_list(
        self, auth_client, member_project, shot_factory
    ):
        shot_factory(project=member_project)

        body = auth_client.get(_list_url(member_project, "?task=999999")).json()

        assert body["items"] == []
        assert body["total"] == 0

    @pytest.mark.parametrize("raw", ["abc", "1,,x", "0", "-3", "1,none,x"])
    def test_malformed_value_is_rejected(self, auth_client, member_project, raw):
        response = auth_client.get(_list_url(member_project, f"?task={raw}"))

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_without_task_filter_every_shot_is_listed(
        self, auth_client, member_project, shot_factory
    ):
        shot_factory(project=member_project)
        shot_factory(project=member_project)

        body = auth_client.get(_list_url(member_project)).json()

        assert body["total"] == 2

    def test_task_type_filter_still_works(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        cleanup = member_project.company.task_types.get(abbreviation="CLN")
        comp = member_project.company.task_types.get(abbreviation="COMP")
        with_cleanup = shot_factory(project=member_project)
        with_comp = shot_factory(project=member_project)
        shot_task_factory(
            shot=with_cleanup,
            task=task_factory(project=member_project, type=cleanup),
        )
        shot_task_factory(
            shot=with_comp,
            task=task_factory(project=member_project, type=comp),
        )

        response = auth_client.get(
            _list_url(member_project, f"?task_type={cleanup.id}")
        )

        assert response.status_code == HTTPStatus.OK
        assert [i["id"] for i in response.json()["items"]] == [with_cleanup.id]

    def test_shot_with_two_selected_tasks_listed_once(
        self,
        auth_client,
        member_project,
        shot_factory,
        task_factory,
        shot_task_factory,
    ):
        task_a = task_factory(project=member_project, name="A")
        task_b = task_factory(project=member_project, name="B")
        shot = shot_factory(project=member_project)
        shot_task_factory(shot=shot, task=task_a)
        shot_task_factory(shot=shot, task=task_b)

        body = auth_client.get(
            _list_url(member_project, f"?task={task_a.id},{task_b.id}")
        ).json()

        assert len(body["items"]) == 1
        assert body["total"] == 1


class TestFilterShotsByTaskWithRoleScope:
    def test_filters_only_visible_shots(
        self,
        auth_client,
        member_project,
        user_factory,
        shot_factory,
        task_factory,
        shot_task_factory,
        project_membership_factory,
        django_user_model,
    ):
        colleague = user_factory()
        _freelancer = django_user_model.objects.create(
            email="freelancer@test.com",
            first_name="Freelance",
            last_name="User",
        )
        project_membership_factory(
            user=colleague, project=member_project, role="freelancer"
        )
        visible_shot = shot_factory(project=member_project)
        hidden_shot = shot_factory(project=member_project)
        task = task_factory(project=member_project)
        shot_task_factory(shot=visible_shot, task=task, assignee=colleague)
        shot_task_factory(shot=hidden_shot, task=task, assignee=colleague)

        # Auth user (full access) still sees all shots.
        response = auth_client.get(_list_url(member_project, f"?task={task.id}"))
        assert _ids(response) == {visible_shot.id, hidden_shot.id}
