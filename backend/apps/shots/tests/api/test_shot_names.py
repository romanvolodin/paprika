from http import HTTPStatus

import pytest


pytestmark = pytest.mark.django_db


@pytest.fixture
def project(project_factory):
    return project_factory()


@pytest.fixture
def mine(project, shot_factory):
    return shot_factory(project=project, name="PRJ_0010")


@pytest.fixture
def other(project, shot_factory):
    return shot_factory(project=project, name="PRJ_0020")


def _url(project):
    return f"/api/v1/projects/{project.id}/shot-names/"


def _names(response):
    return [item["name"] for item in response.json()["items"]]


class TestProjectShotNames:
    def test_lists_visible_shots_as_id_and_name_only(
        self, auth_client, auth_user, project, mine, project_membership_factory
    ):
        project_membership_factory(user=auth_user, project=project, role="executor")

        response = auth_client.get(_url(project))

        assert response.status_code == HTTPStatus.OK
        assert response.json() == {"items": [{"id": mine.id, "name": "PRJ_0010"}]}

    def test_is_ordered_by_name(
        self, auth_client, auth_user, project, other, mine, project_membership_factory
    ):
        project_membership_factory(user=auth_user, project=project, role="executor")

        response = auth_client.get(_url(project))

        assert _names(response) == ["PRJ_0010", "PRJ_0020"]

    def test_a_hidden_shot_is_not_listed(
        self,
        auth_client,
        auth_user,
        project,
        mine,
        other,
        project_membership_factory,
        shot_task_factory,
    ):
        project_membership_factory(user=auth_user, project=project, role="freelancer")
        shot_task_factory(shot=mine, assignee=auth_user)

        response = auth_client.get(_url(project))

        assert _names(response) == ["PRJ_0010"]

    def test_without_assignments_the_list_is_empty_not_missing(
        self, auth_client, auth_user, project, other, project_membership_factory
    ):
        project_membership_factory(user=auth_user, project=project, role="freelancer")

        response = auth_client.get(_url(project))

        assert response.status_code == HTTPStatus.OK
        assert response.json()["items"] == []

    def test_a_non_member_gets_a_404(self, auth_client, project, shot_factory):
        shot_factory(project=project)

        response = auth_client.get(_url(project))

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_an_unknown_project_gets_a_404(self, auth_client):
        response = auth_client.get("/api/v1/projects/999999/shot-names/")

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_requires_authentication(self, client, project, shot_factory):
        shot_factory(project=project)

        response = client.get(_url(project))

        assert response.status_code == HTTPStatus.UNAUTHORIZED
